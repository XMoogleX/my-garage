"use strict";
const APP_VERSION = "0.4.1", KEY = "my-garage-v1", $ = (id) => document.getElementById(id), uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2), esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), num = (x) => Number(x) || 0, money = (x) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(num(x)), miles = (x) => Math.round(num(x)).toLocaleString("en-US") + " mi", rate = (x) => num(x).toFixed(4), today = () => {
  let d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}, day = (s) => new Date(s + "T12:00:00"), days = (a, b) => Math.round((day(b) - day(a)) / 864e5), fmt = (s) => s ? day(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not recorded", monthAdd = (s, n) => {
  let d = day(s), orig = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(orig, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const categories = ["Fuel", "Maintenance", "Repair", "Insurance", "Registration", "Parking / tolls", "Other", "Loan interest", "Loan payment", "Purchase"];
const tabs = [["garage", "\u25B0", "Garage"], ["service", "\u2692", "Service"], ["fuel", '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" style="vertical-align:-.12em"><path d="M12 2.5c3.5 4.2 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 2.5-6.3 6-10.5z"/></svg>', "Fuel"], ["mileage", "\u25F4", "Mileage"], ["savings", "\u25C8", "Savings"], ["costs", "\u25A5", "Costs"]];
const fresh = () => ({ version: 1, vehicles: [], readings: [], plans: [], services: [], expenses: [], funds: [], active: null });
let db = fresh(), storageIssue = false, unreadableCopy = false;
{
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      let parsed = JSON.parse(raw);
      validate(parsed);
      db = parsed;
    }
  } catch (e) {
    storageIssue = true;
    console.error(e);
    if (raw) {
      unreadableCopy = true;
      try {
        if (!localStorage.getItem(KEY + "-unreadable")) localStorage.setItem(KEY + "-unreadable", raw);
      } catch {
      }
    }
  }
}
let tab = "garage", serviceFilter = "schedule", costFilter = "all", fuelFilter = "all", toastTimer;
function validate(o) {
  if (!o || o.version !== 1) throw Error("Unsupported backup version.");
  for (let k of ["vehicles", "readings", "plans", "services", "expenses", "funds"]) {
    if (!Array.isArray(o[k]) || o[k].some((x) => !x || typeof x !== "object" || typeof x.id !== "string")) throw Error("Invalid backup: " + k);
    if (new Set(o[k].map((x) => x.id)).size !== o[k].length) throw Error("Duplicate IDs in " + k);
  }
  let ids = new Set(o.vehicles.map((v) => v.id));
  for (let k of ["readings", "plans", "services", "expenses", "funds"]) if (o[k].some((x) => !ids.has(x.vid))) throw Error("Backup contains an unknown vehicle.");
  checkFields(o);
  if (o.active && !ids.has(o.active)) o.active = null;
}
function checkFields(o) {
  const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + "T12:00:00")), isNum = (x) => typeof x === "number" ? Number.isFinite(x) : typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x)), optNum = (x) => x == null || x === "" || isNum(x), optDate = (x) => x == null || x === "" || isDate(x);
  const rules = {
    vehicles: (v) => isDate(v.startDate) && isNum(v.startOdo) && optNum(v.annualMiles) && optNum(v.payPeriods) && optNum(v.repairRate) && optNum(v.year) && (v.historical == null || typeof v.historical === "object" && isDate(v.historical.asOf) && optNum(v.historical.gallons) && (v.historical.amounts == null || typeof v.historical.amounts === "object" && Object.values(v.historical.amounts).every(optNum))),
    readings: (r) => isDate(r.date) && isNum(r.odo),
    plans: (p) => optNum(p.intervalMiles) && optNum(p.intervalMonths) && optNum(p.cost) && optNum(p.lastOdo) && optDate(p.lastDate),
    services: (s) => isDate(s.date) && optNum(s.odo) && optNum(s.cost),
    expenses: (e) => isDate(e.date) && isNum(e.amount) && optNum(e.gallons) && optNum(e.odo) && (e.fuel == null || e.fuel === "" || e.fuel === "gasoline" || e.fuel === "e85"),
    funds: (f) => isDate(f.date) && isNum(f.amount) && typeof f.bucket === "string"
  };
  for (let k in rules) o[k].forEach((x, i) => {
    if (!rules[k](x)) throw Error("Invalid backup: " + k + " record " + (i + 1) + " has a missing or malformed field.");
  });
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    storageIssue = false;
  } catch (e) {
    storageIssue = true;
    toast("Storage failed. Export a backup now.");
  }
  render();
  if (!storageIssue) queueCloud();
}
function toast(s) {
  $("toast").textContent = s;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").hidden = true, 3300);
}
function vehicle() {
  return db.vehicles.find((x) => x.id === db.active) || db.vehicles[0] || null;
}
function own(k, v = vehicle()) {
  return v ? db[k].filter((x) => x.vid === v.id) : [];
}
function vname(v) {
  return v.name || [v.year, v.make, v.model].filter(Boolean).join(" ") || "Vehicle";
}
const hasOdo = (x) => x.odo !== null && x.odo !== void 0 && x.odo !== "";
const FUELS = { gasoline: "Gasoline", e85: "E85" };
const fuelOf = (e) => e.fuel === "e85" ? "e85" : "gasoline";
const isFill = (e) => e.category === "Fuel" && num(e.gallons) > 0 && hasOdo(e);
function points(v) {
  return [{ id: "base", date: v.startDate, odo: num(v.startOdo) }, ...own("readings", v), ...own("services", v).filter((s) => s.odo !== null && s.odo !== "").map((s) => ({ date: s.date, odo: num(s.odo) })), ...own("expenses", v).filter(hasOdo).map((e) => ({ date: e.date, odo: num(e.odo) }))].sort((a, b) => a.date.localeCompare(b.date) || num(a.odo) - num(b.odo));
}
function odo(v) {
  return Math.max(0, ...points(v).map((x) => num(x.odo)));
}
function distance(v) {
  return Math.max(0, odo(v) - num(v.startOdo));
}
function annual(v) {
  let p = points(v), first = p[0], last = p.at(-1), span = days(first.date, last.date), diff = num(last.odo) - num(first.odo);
  return span >= 30 && diff > 0 ? { value: diff / span * 365.25, source: "Mileage history" } : { value: num(v.annualMiles), source: "Manual estimate" };
}
function lastDone(p, v) {
  let logs = own("services", v).filter((x) => x.planId === p.id).sort((a, b) => b.date.localeCompare(a.date) || num(b.odo) - num(a.odo) || String(b.created || "").localeCompare(String(a.created || "")));
  let base = { date: p.lastDate || "", odo: p.lastOdo ?? null }, log = logs[0];
  if (!log) return base;
  if (base.date && base.date > log.date) return base;
  if (!base.date && base.odo !== null && num(base.odo) > num(log.odo)) return base;
  return log;
}
function fundBalance(v, bucket) {
  return own("funds", v).filter((f) => f.bucket === bucket).reduce((a, f) => a + num(f.amount), 0) - own("services", v).filter((s) => s.funded && (s.planId || "repair") === bucket).reduce((a, s) => a + num(s.cost), 0);
}
function planInfo(p, v) {
  let last = lastDone(p, v), dueOdo = p.intervalMiles && last.odo !== null && last.odo !== "" ? num(last.odo) + num(p.intervalMiles) : null, dueDate = p.intervalMonths && last.date ? monthAdd(last.date, num(p.intervalMonths)) : "", remaining = dueOdo === null ? null : dueOdo - odo(v), daysLeft = dueDate ? days(today(), dueDate) : null, expected = num(annual(v).value), estimatedMiles = daysLeft === null || !expected ? null : daysLeft / 365.25 * expected, known = [remaining, estimatedMiles].filter((x) => x !== null), effective = known.length ? Math.min(...known) : null, ratios = [];
  if (remaining !== null) ratios.push(1 - remaining / p.intervalMiles);
  if (daysLeft !== null) {
    let total = days(last.date, dueDate);
    if (total > 0) ratios.push(1 - daysLeft / total);
  }
  let progress2 = ratios.length ? Math.max(...ratios) : 0, over = remaining !== null && remaining <= 0 || daysLeft !== null && daysLeft <= 0, near = remaining !== null && remaining <= 500 || daysLeft !== null && daysLeft <= 30 || progress2 >= 0.9, missing = p.intervalMiles && dueOdo === null || p.intervalMonths && !dueDate, status = over ? "Due now" : near ? "Due soon" : missing ? "Needs baseline" : "On track", style = over ? "bad" : near ? "warn" : missing ? "neutral" : "", cost = num(p.cost), balance = fundBalance(v, p.id), gap = Math.max(0, cost - balance), cycle = [num(p.intervalMiles) || null, p.intervalMonths && expected ? num(p.intervalMonths) / 12 * expected : null].filter((x) => x !== null), normal = cycle.length ? cost / Math.min(...cycle) : null, catchup = over ? gap === 0 ? 0 : null : effective !== null && effective > 0 ? gap / effective : gap === 0 ? 0 : null;
  return { p, last, dueOdo, dueDate, remaining, daysLeft, progress: progress2, status, style, over, near, missing, cost, balance, gap, normal, catchup, effective };
}
function infos(v) {
  return own("plans", v).map((p) => planInfo(p, v)).sort((a, b) => Number(b.over) - Number(a.over) || Number(b.near) - Number(a.near) || b.progress - a.progress);
}
function act(action, id = "", extra = "") {
  return `data-action="${action}" data-id="${esc(id)}" ${extra}`;
}
function btn(text, action, id = "", cls = "") {
  return `<button type="button" class="${cls}" ${act(action, id)}>${text}</button>`;
}
function empty(title, desc, button = "") {
  return `<div class="empty"><h2>${title}</h2><p>${desc}</p>${button}</div>`;
}
function metric(label, value, sub = "", green = false) {
  return `<div class="card"><div class="kpi-label">${label}</div><div class="metric ${green ? "green" : ""}">${value}</div><div class="sub">${sub}</div></div>`;
}
function head(title, desc, actions = "") {
  return `<div class="head"><div><h1>${title}</h1><p>${desc}</p></div><div class="actions">${actions}</div></div>`;
}
function entryButtons(edit, del2, id) {
  return `<div class="entry-buttons">${btn("Edit", edit, id)}${btn("Delete", del2, id, "danger")}</div>`;
}
function progress(value, style = "") {
  return `<div class="progress"><i class="${style}" style="width:${Math.max(0, Math.min(100, value * 100))}%"></i></div>`;
}
function fuelStats(v) {
  const fills = own("expenses", v).filter(isFill).sort((a2, b2) => num(a2.odo) - num(b2.odo) || a2.date.localeCompare(b2.date));
  const segments = new Map();
  let anchor = null, gal = 0, partialCost = 0, kinds = new Set(), prevType = null, prev = null;
  const start = (f) => {
    anchor = f;
    gal = 0;
    partialCost = 0;
    kinds = new Set([fuelOf(f)]);
    prevType = f.skipped || !prev ? null : fuelOf(prev);
  };
  for (const f of fills) {
    if (f.skipped) {
      anchor = null;
      gal = 0;
      partialCost = 0;
      kinds = new Set();
    }
    if (anchor) {
      gal += num(f.gallons);
      if (f.full) {
        const mi = num(f.odo) - num(anchor.odo);
        if (mi > 0 && gal > 0) {
          const type = kinds.size === 1 && (prevType === null || prevType === [...kinds][0]) ? [...kinds][0] : "mixed";
          const cost = type !== "mixed" && fuelOf(f) !== type ? partialCost + num(f.gallons) * (num(anchor.amount) / num(anchor.gallons)) : partialCost + num(f.amount);
          segments.set(f.id, { fill: f, miles: mi, gallons: gal, cost, mpg: mi / gal, type });
        }
        start(f);
      } else {
        partialCost += num(f.amount);
        kinds.add(fuelOf(f));
      }
    } else if (f.full) {
      start(f);
    }
    prev = f;
  }
  const summarize = (list, rows) => {
    const sum = (k) => list.reduce((s, x) => s + x[k], 0), g = rows.reduce((s, f) => s + num(f.gallons), 0), c = rows.reduce((s, f) => s + num(f.amount), 0);
    return { list, fills: rows, avg: sum("gallons") > 0 ? sum("miles") / sum("gallons") : null, last: list.at(-1) || null, costPerMile: sum("miles") > 0 ? sum("cost") / sum("miles") : null, avgPrice: g > 0 ? c / g : null };
  };
  const all = [...segments.values()], types = Object.keys(FUELS).filter((k) => fills.some((f) => fuelOf(f) === k));
  const by = Object.fromEntries(Object.keys(FUELS).map((k) => [k, summarize(all.filter((x) => x.type === k), fills.filter((f) => fuelOf(f) === k))]));
  return { ...summarize(all.filter((x) => x.type !== "mixed"), fills), segments, types, by };
}
function planCard(i, mini = false) {
  let { p, last, dueOdo, dueDate, remaining, daysLeft, style, status } = i;
  return `<article class="card"><div class="lineitem"><div><h3>${esc(p.name)}</h3><div class="sub">${[p.intervalMiles ? `Every ${miles(p.intervalMiles)}` : "", p.intervalMonths ? `Every ${esc(p.intervalMonths)} mo` : ""].filter(Boolean).join(" or ")}</div></div><span class="pill ${style}">${status}</span></div>${progress(i.progress, style)}<div class="details">${remaining !== null ? `<span><b>${miles(Math.abs(remaining))}</b> ${remaining < 0 ? "overdue" : "remaining"}</span>` : ""}${dueDate ? `<span><b>${fmt(dueDate)}</b> due</span>` : ""}${i.missing ? "<span>Record last service to calculate all intervals.</span>" : ""}</div>${mini ? "" : `<div class="details"><span>Next odometer: <b>${dueOdo === null ? "\u2014" : miles(dueOdo)}</b></span><span>Estimated cost: <b>${money(p.cost)}</b></span></div><div class="actions" style="margin-top:12px">${btn("Log service", "addService", p.id, "primary small")}${btn("Edit", "editPlan", p.id, "small")}${btn("Delete", "delPlan", p.id, "small danger")}</div>`}</article>`;
}
function render() {
  let v = vehicle();
  if (v) db.active = v.id;
  for (let id of ["desktopNav", "mobileNav"]) $(id).innerHTML = tabs.map(([key, ico, name]) => `<button type="button" class="${tab === key ? "active" : ""}" data-tab="${key}"><span class="ico">${ico}</span><span>${name}</span></button>`).join("");
  $("picker").innerHTML = v ? `<label for="vehicleSelect">Active vehicle</label><select id="vehicleSelect" aria-label="Active vehicle">${db.vehicles.map((x) => `<option value="${esc(x.id)}" ${x.id === v.id ? "selected" : ""}>${esc(vname(x))}</option>`).join("")}</select>` : "";
  let view;
  if (tab === "settings") view = settings();
  else if (!v && tab !== "garage") view = head("Your garage", "Add a vehicle to start tracking.") + empty("No vehicles yet", "Your service history, mileage and costs will appear here.", btn("Add vehicle", "addVehicle", "", "primary"));
  else view = ({ garage, service, fuel, mileage, savings, costs }[tab] || garage)(v);
  $("screen").innerHTML = (storageIssue ? '<div class="notice warn">Local storage could not be read or saved. Export any visible records before reloading.</div>' : "") + (unreadableCopy ? '<div class="notice warn">Saved data on this device could not be read (damaged, or written by a newer version). A raw copy was kept under the browser storage key ' + KEY + "-unreadable. Import a JSON backup or update the app before adding records.</div>" : "") + view;
}
function garage(v) {
  let h = head("Your garage", "Maintain your vehicles. Know what they cost.", btn("Add vehicle", "addVehicle", "", "primary") + (v ? btn("Update mileage", "quickReading", "", "small") : "") + btn("Settings", "settings", "", "small"));
  if (!v) return h + empty("Start with your first vehicle", "Enter your starting mileage and an annual driving estimate. Everything else is optional.", btn("Add a vehicle", "addVehicle", "", "primary"));
  let all = infos(v), due = all.filter((i) => i.over || i.near), a = annual(v);
  return h + `<div class="grid">${metric("Current odometer", miles(odo(v)), esc(vname(v)))}${metric("Maintenance alerts", due.length, `${all.filter((i) => i.over).length} due now \xB7 ${all.filter((i) => i.near && !i.over).length} due soon`, true)}${metric("Annual driving", miles(a.value), a.source)}</div><div class="section"><h2>Quick log</h2></div><div class="actions quick">${btn("Fill-up", "addFuel", "", "primary")}${btn("Service / repair", "addService")}${btn("Odometer", "quickReading")}</div><div class="section"><h2>Upcoming service</h2>${btn("View schedule", "goService", "", "small")}</div><div class="stack">${all.length ? all.slice(0, 3).map((i) => planCard(i, true)).join("") : empty("No maintenance schedule", "Add an interval and estimated cost for each service.", btn("Add maintenance item", "addPlan", "", "primary"))}</div><div class="section"><h2>Vehicles</h2><span class="sub">${db.vehicles.length} total</span></div><div class="two">${db.vehicles.map((x) => `<article class="card vehicle-card ${x.id === v.id ? "selected" : ""}"><div class="title-line"><span class="eyebrow">${esc([x.year, x.make, x.model].filter(Boolean).join(" ") || "Vehicle")}</span>${x.id === v.id ? '<span class="pill">Active</span>' : ""}</div><h2>${esc(vname(x))}</h2><div class="metric">${miles(odo(x))}</div><p class="sub">${esc(x.engine || "")}${x.engine && x.trim ? " \xB7 " : ""}${esc(x.trim || "")}</p>${x.notes ? `<p class="service-note">${esc(x.notes)}</p>` : ""}<div class="actions">${x.id !== v.id ? btn("Select", "selectVehicle", x.id, "small primary") : btn("Log mileage", "addReading", "", "small primary")}${btn("Edit", "editVehicle", x.id, "small")}${btn("Delete", "delVehicle", x.id, "small danger")}</div></article>`).join("")}</div>`;
}
function service(v) {
  let list = infos(v), history = own("services", v).sort((a, b) => b.date.localeCompare(a.date) || num(b.odo) - num(a.odo));
  return head("Service", "Plan preventive maintenance and record completed work.", btn("Add schedule", "addPlan", "", "primary") + btn("Log service / repair", "addService")) + `<div class="filters"><button data-service-filter="schedule" class="${serviceFilter === "schedule" ? "active" : ""}">Schedule (${list.length})</button><button data-service-filter="history" class="${serviceFilter === "history" ? "active" : ""}">History (${history.length})</button></div><div class="stack">${serviceFilter === "schedule" ? list.length ? list.map((i) => planCard(i)).join("") : empty("No scheduled services", "Add oil changes, tires, fluids, or any other maintenance item.", btn("Add schedule", "addPlan", "", "primary")) : history.length ? history.map((s) => `<article class="card"><div class="lineitem"><div><h3>${esc(s.name)}</h3><div class="sub">${fmt(s.date)} \xB7 ${miles(s.odo)} \xB7 ${esc(s.type)}</div></div><div class="right"><b>${money(s.cost)}</b><div class="sub">${esc(s.who || "")}</div></div></div>${s.notes ? `<p class="service-note">${esc(s.notes)}</p>` : ""}${s.funded ? '<div class="details">Paid from tracked savings</div>' : ""}${entryButtons("editService", "delService", s.id)}</article>`).join("") : empty("No service history", "Log completed maintenance or repairs here.", btn("Log service", "addService", "", "primary"))}</div>`;
}
function fuel(v) {
  const s = fuelStats(v), gal = (x) => num(x).toLocaleString("en-US", { maximumFractionDigits: 3 }), multi = s.types.length > 1;
  const filter = multi && s.types.includes(fuelFilter) ? fuelFilter : "all", t = multi ? filter === "all" ? null : filter : s.types[0];
  const h = head("Fuel", "Log fill-ups and track fuel economy.", btn("Log fill-up", "addFuel", "", "primary"));
  if (!s.fills.length) return h + empty("No fill-ups yet", "Log a fill-up with the odometer reading and gallons. After two full tanks you will see your miles per gallon.", btn("Log fill-up", "addFuel", "", "primary"));
  const st = t ? s.by[t] : null, rows = (t ? s.fills.filter((f) => fuelOf(f) === t || s.segments.get(f.id)?.type === t) : s.fills).slice().reverse();
  const filters = multi ? `<div class="filters">${["all", ...s.types].map((k) => `<button type="button" data-fuel-filter="${k}" class="${filter === k ? "active" : ""}">${k === "all" ? "All fuels" : FUELS[k]}</button>`).join("")}</div>` : "";
  const tanks = (n) => `${n} measured tank${n === 1 ? "" : "s"}`;
  let top = "";
  if (st) {
    const recent = st.list.slice(-12), hi = Math.max(0, ...recent.map((x) => x.mpg)), lo = Math.min(...recent.map((x) => x.mpg));
    const trend = recent.length >= 2 ? `<article class="card"><h2>MPG by tank</h2><div class="spark" role="img" aria-label="Miles per gallon for the last ${recent.length} tanks, from ${lo.toFixed(1)} to ${hi.toFixed(1)}">${recent.map((x) => `<i style="height:${Math.max(12, x.mpg / hi * 100)}%" title="${esc(fmt(x.fill.date))}: ${x.mpg.toFixed(1)} MPG"></i>`).join("")}</div><div class="details"><span>Last ${recent.length} tanks</span><span>Low <b>${lo.toFixed(1)}</b></span><span>High <b>${hi.toFixed(1)}</b></span></div></article>` : "";
    top = `<div class="grid">${metric("Average MPG", st.avg === null ? "\u2014" : st.avg.toFixed(1), st.list.length ? tanks(st.list.length) : "Needs two full tanks" + (multi ? " in a row" : ""), true)}${metric("Last tank", st.last ? st.last.mpg.toFixed(1) + " MPG" : "\u2014", st.last ? `${fmt(st.last.fill.date)} \xB7 ${miles(st.last.miles)}` : "Not measured yet")}${metric("Fuel cost / mile", st.costPerMile === null ? "\u2014" : "$" + rate(st.costPerMile), st.avgPrice ? `$${st.avgPrice.toFixed(3)} avg per gallon` : "")}</div>${trend}`;
  } else {
    const row = (k) => {
      const b = s.by[k];
      return `<div class="lineitem" style="margin-top:12px"><div><h3>${FUELS[k]}</h3><div class="sub">${b.list.length ? tanks(b.list.length) : "Needs two full tanks in a row"} \xB7 ${b.fills.length} fill-up${b.fills.length === 1 ? "" : "s"}</div></div><div class="right"><b>${b.avg === null ? "\u2014" : b.avg.toFixed(1) + " MPG"}</b><div class="sub">${b.costPerMile === null ? "" : "$" + rate(b.costPerMile) + "/mi \xB7 "}${b.avgPrice ? "$" + b.avgPrice.toFixed(3) + "/gal" : ""}</div></div></div>`;
    }, g = s.by.gasoline, e = s.by.e85;
    let cmp = "";
    if (g.avg !== null && e.avg !== null) {
      cmp = `E85 gets ${(e.avg / g.avg * 100).toFixed(0)}% of gasoline\u2019s MPG.`;
      if (g.costPerMile && e.costPerMile) {
        const pct = (1 - e.costPerMile / g.costPerMile) * 100;
        cmp += Math.abs(pct) < 0.5 ? " Per mile it costs about the same as gasoline." : ` Per mile it costs ${Math.abs(pct).toFixed(0)}% ${pct > 0 ? "less" : "more"} than gasoline.`;
      }
    }
    top = `<article class="card"><h2>Gasoline vs E85</h2>${s.types.map(row).join("")}${cmp ? `<p class="sub" style="margin-top:10px">${cmp}</p>` : ""}</article>`;
  }
  return h + filters + top + `<div class="notice">MPG is measured between full tanks: miles driven divided by the gallons added since the earlier full fill-up. Your first full fill-up is only the starting point. Partial fills count toward the next full one. If you forgot to log a fill-up, tick that box on the next entry so the gap is not counted.${multi ? " Each tank counts toward the fuel it was driven on, which is the fuel from the fill-up that started it. The refill only replaces what was used. The first tank after a switch is a blend of both fuels, so it is left out of the per-fuel numbers." : ""}</div><div class="section"><h2>Fill-up history</h2><span class="sub">${rows.length} logged</span></div><div class="stack">${rows.map((f) => {
    const seg = s.segments.get(f.id), mixed = seg && seg.type === "mixed", odd = seg && !mixed && (seg.mpg < 3 || seg.mpg > 150);
    return `<article class="card"><div class="lineitem"><div><h3>${gal(f.gallons)} gal \xB7 ${money(f.amount)}</h3><div class="sub">${fmt(f.date)} \xB7 ${miles(f.odo)} \xB7 $${(num(f.amount) / num(f.gallons)).toFixed(3)}/gal${multi ? " \xB7 " + FUELS[fuelOf(f)] : ""}</div></div><div class="right">${seg && !mixed ? `<b>${seg.mpg.toFixed(1)}</b> <span class="sub">MPG${multi ? " on " + FUELS[seg.type] : ""}</span>` : `<span class="sub">${mixed ? "Mixed fuels" : f.full ? "Starting point" : "Partial fill"}</span>`}${entryButtons("editFuel", "delFuel", f.id)}</div></div>${seg ? `<div class="details"><span>${miles(seg.miles)} on ${seg.gallons.toFixed(2)} gal</span><span>$${rate(seg.cost / seg.miles)} per mile</span></div>` : ""}${mixed ? '<p class="service-note">This tank was a blend of gasoline and E85, so its MPG is not counted for either fuel.</p>' : ""}${f.skipped ? '<p class="service-note">A previous fill-up was not logged, so measuring starts again here.</p>' : ""}${odd ? '<p class="service-note">This looks unusual. Check the odometer and gallons for this and the previous fill-up.</p>' : ""}${f.notes ? `<p class="service-note">${esc(f.notes)}</p>` : ""}</article>`;
  }).join("")}</div>`;
}
function mileage(v) {
  let a = annual(v), rows = own("readings", v).sort((a2, b) => b.date.localeCompare(a2.date) || b.odo - a2.odo);
  return head("Mileage", "Keep the odometer current to update service reminders.", btn("Log mileage", "addReading", "", "primary")) + `<div class="grid">${metric("Odometer", miles(odo(v)), "Highest recorded reading")}${metric("Distance tracked", miles(distance(v)), `Since ${fmt(v.startDate)}`)}${metric("Estimated annual miles", miles(a.value), a.source, true)}</div><div class="notice">The annual estimate uses your actual first and latest readings once they span at least 30 days and show positive mileage. Before that it uses the vehicle\u2019s manual estimate. Service logs and fuel fill-ups also count as odometer readings.</div><div class="section"><h2>Odometer history</h2></div><div class="stack">${rows.map((r) => `<article class="card"><div class="lineitem"><div><h3>${miles(r.odo)}</h3><div class="sub">${fmt(r.date)}${r.notes ? " \xB7 " + esc(r.notes) : ""}</div></div><div>${entryButtons("editReading", "delReading", r.id)}</div></div></article>`).join("")}<article class="card"><div class="lineitem"><div><h3>${miles(v.startOdo)}</h3><div class="sub">${fmt(v.startDate)} \xB7 Starting reading</div></div>${btn("Edit vehicle", "editVehicle", v.id, "small")}</div></article></div>`;
}
function fundBreakdown(i, annualMiles, periods) {
  if (i.over) return `<div class="details"><span>Needed now <b>${money(i.gap)}</b></span></div>`;
  if (i.catchup === null || !annualMiles) return '<p class="sub">Add a due estimate and annual mileage for paycheck calculations.</p>';
  let normal = i.normal === null ? null : i.normal * annualMiles / periods, deposit = Math.min(i.gap, i.catchup * annualMiles / periods), diff = normal === null ? null : deposit - normal;
  return `<div class="details"><span>Normal / paycheck <b>${normal === null ? "\u2014" : money(normal)}</b></span>${diff === null ? "" : `<span>${diff >= 0 ? "Additional catch-up" : "Below normal pace"} <b>${money(Math.abs(diff))}</b></span>`}</div><div class="details"><span>Recommended deposit <b class="green">${money(deposit)}</b></span></div>`;
}
function savings(v) {
  let list = infos(v), a = annual(v), repair = num(v.repairRate), normal = list.reduce((s, i) => s + (i.normal ?? 0), 0) + repair, catchup = list.reduce((s, i) => s + (i.catchup ?? 0), 0) + repair, unknown = list.filter((i) => i.catchup === null && i.gap > 0 && !i.over), immediate = list.filter((i) => i.over).reduce((s, i) => s + i.gap, 0), periods = num(v.payPeriods) || 26, deposit = a.value / periods * repair + list.reduce((sum, i) => sum + (i.catchup === null ? 0 : Math.min(i.gap, i.catchup * a.value / periods)), 0), orphans = own("funds", v).filter((f) => f.bucket !== "repair" && !list.some((i) => i.p.id === f.bucket)), archived = [...new Set([...orphans.map((f) => f.bucket), ...own("services", v).filter((s) => s.funded && s.planId && !list.some((i) => i.p.id === s.planId)).map((s) => s.planId)])].reduce((sum, b) => sum + fundBalance(v, b), 0), total = list.reduce((s, i) => s + i.balance, 0) + fundBalance(v, "repair") + archived;
  return head("Savings", "Turn maintenance intervals into a funded plan.", btn("Record savings", "addFund", "", "primary") + btn("Edit assumptions", "editVehicle", v.id, "small")) + `<div class="grid">${metric("Recommended / paycheck", money(deposit), `${periods} paychecks/year \xB7 ${miles(a.value / periods)}/check`, true)}${metric("Long-run reserve rate", "$" + rate(normal) + "/mi", "Scheduled maintenance + repair reserve")}${metric("Tracked fund balance", money(total), "Virtual allocations, not bank-linked")}</div>${immediate > 0 ? `<div class="notice warn"><b>${money(immediate)} needed now</b> for due services. This is separate from the future paycheck recommendation.</div>` : ""}${unknown.length ? `<div class="notice warn">${unknown.length} underfunded item(s) have no usable next due estimate. Add last-service baselines or an annual mileage estimate; the paycheck total excludes uncalculable amounts.</div>` : ""}${!a.value ? '<div class="notice warn">Enter an annual mileage estimate to calculate paycheck savings.</div>' : ""}<div class="two"><article class="card"><h2>Catch-up funding pace</h2><div class="details"><span>Adjusted savings rate (including repair reserve) <b>$${rate(catchup)}/mi</b></span></div><div class="metric green">${money(deposit * periods / 12)}<span class="sub"> / month</span></div><p class="sub">Remaining cost divided by estimated miles until the earlier mileage or time deadline. Individual deposits are capped at the remaining funding gap. Fully funded items need no additional deposits until service is logged.</p></article><article class="card"><h2>Unexpected repairs</h2><div class="metric">${money(fundBalance(v, "repair"))}</div><div class="sub">Repair reserve \xB7 $${rate(repair)}/mi</div><div class="actions" style="margin-top:12px">${btn("Add / adjust funds", "addFund", "repair", "small")}${btn("Change rate", "editVehicle", v.id, "small")}</div></article></div><div class="section"><h2>Maintenance buckets</h2><span class="sub">${list.length} goals</span></div><div class="stack">${list.length ? list.map((i) => `<article class="card"><div class="lineitem"><div><h3>${esc(i.p.name)}</h3><div class="sub">${i.over ? "Due now" : i.effective !== null ? miles(Math.max(0, i.effective)) + " estimated until due" : "Due estimate unavailable"}</div></div><div class="right"><b>${money(i.balance)} / ${money(i.cost)}</b><div class="sub">${money(i.gap)} still needed</div></div></div>${progress(i.cost ? i.balance / i.cost : 0, i.over ? "bad" : "")}<div class="details"><span>Normal rate <b>${i.normal === null ? "\u2014" : "$" + rate(i.normal) + "/mi"}</b></span><span>Catch-up rate <b>${i.catchup === null ? "\u2014" : "$" + rate(i.catchup) + "/mi"}</b></span></div>${fundBreakdown(i, a.value, periods)}<div class="actions" style="margin-top:10px">${btn("Add / adjust funds", "addFund", i.p.id, "small")}${btn("Edit goal", "editPlan", i.p.id, "small")}</div></article>`).join("") : empty("No maintenance buckets", "Every scheduled service becomes a savings goal.", btn("Add schedule", "addPlan", "", "primary"))}</div><div class="section"><h2>Fund transactions</h2></div><div class="stack">${own("funds", v).sort((a2, b) => b.date.localeCompare(a2.date)).map((f) => `<article class="card"><div class="lineitem"><div><h3>${esc(f.bucket === "repair" ? "Repair reserve" : list.find((i) => i.p.id === f.bucket)?.p.name || "Archived bucket")}</h3><div class="sub">${fmt(f.date)}${f.notes ? " \xB7 " + esc(f.notes) : ""}</div></div><div class="right"><b>${money(f.amount)}</b>${entryButtons("editFund", "delFund", f.id)}</div></div></article>`).join("") || '<p class="sub">No deposits recorded yet. Savings transfers are not ownership expenses.</p>'}${archived !== 0 ? `<div class="notice warn">Archived buckets contain ${money(archived)}, included in your total. Edit their transactions to reallocate funds if needed.</div>` : ""}</div>`;
}
function historicalItems(v) {
  let h = v.historical;
  if (!h) return [];
  return categories.filter((c) => num(h.amounts?.[c]) > 0).map((c) => ({ category: c, amount: num(h.amounts[c]), date: h.asOf, name: "Historical " + c.toLowerCase(), kind: "opening" }));
}
function warnHistorical(v, date) {
  if (v.historical && date <= v.historical.asOf && historicalItems(v).length) ensure(confirm("This date is within your historical balances period. Save only if the amount is NOT already included in those balances, or adjust the historical totals afterward."), "Record not saved.");
}
function historicalForm() {
  let v = vehicle(), h = v.historical || {};
  modal("Historical expense balances", dateField("asOf", "Totals through (inclusive)", h.asOf || today(), { required: true, min: v.startDate, max: today(), help: "Enter only amounts not already logged as individual expenses or services." }) + categories.map((c, i) => decimal("hist" + i, c + " ($)", h.amounts?.[c] ?? "", { help: c === "Loan interest" ? "Do not also include the same interest in loan payments." : "" })).join("") + decimal("gallons", "Historical fuel gallons (optional)", h.gallons ?? "", { full: true, help: "Stored for reference; not used to estimate MPG." }), (f) => {
    validLogDate(f.asOf, v);
    let amounts = Object.fromEntries(categories.map((c, i) => [c, num(f["hist" + i])]));
    let overlapping = [...own("expenses", v), ...own("services", v)].some((e) => e.date <= f.asOf);
    if (overlapping) ensure(confirm("Some existing records fall within this historical period. Confirm the totals EXCLUDE every amount already logged, to prevent double counting."), "Historical balances were not saved.");
    v.historical = { asOf: f.asOf, amounts, gallons: num(f.gallons) };
    tab = "costs";
  });
}
function costs(v) {
  let items = [...own("services", v).map((s) => ({ ...s, category: s.type === "Repair" ? "Repair" : "Maintenance", amount: s.cost, kind: "service" })), ...own("expenses", v).map((e) => ({ ...e, kind: "expense" }))].sort((a, b) => b.date.localeCompare(a.date)), sum = (arr) => arr.reduce((s, e) => s + num(e.amount), 0), opening = historicalItems(v), allItems = [...items, ...opening], operating = allItems.filter((e) => !["Loan payment", "Purchase", "Loan interest"].includes(e.category)), op = sum(operating), cash = sum(allItems), tracked = distance(v), by = categories.map((c) => [c, sum(allItems.filter((e) => e.category === c))]).filter(([, x]) => x > 0), max = Math.max(1, ...by.map(([, x]) => x)), rows = costFilter === "all" ? items : items.filter((e) => e.category === costFilter);
  return head("Costs", "Track actual cash outflows separately from savings.", btn("Add expense", "addExpense", "", "primary") + btn("Historical balances", "historical", "", "small")) + `<div class="grid">${metric("Operating expenses", money(op), "Fuel, service, insurance & other operating costs")}${metric("Operating cost / mile", tracked ? "$" + rate(op / tracked) : "\u2014", `${miles(tracked)} tracked`, true)}${metric("Total cash outflow", money(cash), "Includes recorded loan and purchase payments")}</div><div class="notice">All recorded costs are included since your starting date. Loan payments, loan interest and purchase payments are excluded from operating cost per mile; depreciation is not estimated. Historical balances are included in lifetime totals but kept separate from dated transactions. Record service costs once in Service; they appear here automatically.</div><article class="card"><h2>Spending by category</h2>${by.length ? by.map(([c, x]) => `<div class="barrow"><span>${esc(c)}</span><div class="track"><i style="width:${x / max * 100}%"></i></div><span class="amt">${money(x)}</span></div>`).join("") : '<p class="sub" style="margin-top:10px">No expenses recorded yet.</p>'}</article><div class="section"><h2>Historical balances</h2>${btn("Edit totals", "historical", "", "small")}</div><article class="card">${v.historical ? `<div class="details"><span>Through <b>${fmt(v.historical.asOf)}</b></span><span>Total <b>${money(sum(opening))}</b></span></div>${opening.map((e) => `<div class="lineitem"><span>${esc(e.category)}</span><b>${money(e.amount)}</b></div>`).join("")}${v.historical.gallons ? `<p class="sub">Historical fuel volume: ${num(v.historical.gallons).toLocaleString()} gal</p>` : ""}` : '<p class="sub">Enter older costs in category totals without creating individual transactions. Exclude anything already logged.</p>'}</article><div class="section"><h2>Expense history</h2><select id="costFilter" aria-label="Filter expenses" style="width:auto;max-width:155px"><option value="all">All categories</option>${categories.map((c) => `<option ${costFilter === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div><div class="stack">${rows.length ? rows.map((e) => `<article class="card"><div class="lineitem"><div><h3>${esc(e.name || e.category)}</h3><div class="sub">${fmt(e.date)} \xB7 ${esc(e.category)}${num(e.gallons) > 0 ? ` \xB7 ${num(e.gallons).toLocaleString("en-US", { maximumFractionDigits: 3 })} gal${e.fuel === "e85" ? " \xB7 E85" : ""}` : ""}</div></div><div class="right"><b>${money(e.amount)}</b>${entryButtons(e.kind === "service" ? "editService" : "editExpense", e.kind === "service" ? "delService" : "delExpense", e.id)}</div></div>${e.notes ? `<p class="service-note">${esc(e.notes)}</p>` : ""}</article>`).join("") : empty("No matching expenses", "Log fuel, insurance or other costs, or add a service record.", btn("Add expense", "addExpense", "", "primary"))}</div>`;
}
function settings() {
  return head("Data & settings", "Manage backups and installation.", btn("Back to garage", "goGarage", "", "small")) + `<div class="stack"><article class="card"><h2>Back up your garage</h2><p style="margin:8px 0 14px">Export all vehicles, maintenance schedules, transactions, expenses and history into one JSON file. Import replaces this device\u2019s records.</p><div class="actions">${btn("Export JSON", "export", "", "primary")}${btn("Import JSON", "import")}${btn("Export costs CSV", "csv")}</div></article><article class="card"><h2>Install on your phone</h2><p style="margin-top:8px">Host the project on GitHub Pages (HTTPS), open the URL in Chrome on Android, and choose Add to Home screen or Install app. After the first online visit, the app can load offline.</p></article><article class="card"><h2>Cloud sync</h2>${cloudPanel()}<p class="sub" style="margin-top:12px">Due and upcoming flags appear whenever you open the app or update mileage. Background push notifications are not part of this release.</p></article><p class="sub" style="text-align:center">My Garage v${APP_VERSION} \xB7 backup schema 1</p></div>`;
}
const field = (name, label, value = "", opts = {}) => `<div class="field ${opts.full ? "full" : ""}"><label for="f_${name}">${label}</label>${opts.type === "textarea" ? `<textarea id="f_${name}" name="${name}" ${opts.required ? "required" : ""}>${esc(value)}</textarea>` : opts.options ? `<select id="f_${name}" name="${name}">${opts.options.map(([key, title]) => `<option value="${esc(key)}" ${String(value) === String(key) ? "selected" : ""}>${esc(title)}</option>`).join("")}</select>` : `<input id="f_${name}" name="${name}" type="${opts.type || "text"}" value="${esc(value)}" ${opts.required ? "required" : ""} ${opts.min !== void 0 ? `min="${opts.min}"` : ""} ${opts.max !== void 0 ? `max="${opts.max}"` : ""} ${opts.step ? `step="${opts.step}"` : ""} ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""} ${opts.inputmode ? `inputmode="${opts.inputmode}"` : ""}>`}${opts.help ? `<small>${opts.help}</small>` : ""}</div>`;
const int = (name, label, value = "", opts = {}) => field(name, label, value, { type: "number", min: 0, step: 1, ...opts }), decimal = (name, label, value = "", opts = {}) => field(name, label, value, { type: "number", min: 0, step: ".01", ...opts }), dateField = (name, label, value = "", opts = {}) => field(name, label, value, { type: "date", ...opts }), check = (name, label, checked = false) => `<div class="field full"><label class="check"><input type="checkbox" name="${name}" ${checked ? "checked" : ""}>${label}</label></div>`;
let submitHandler = null;
function modal(title, fields, fn) {
  $("dialogTitle").textContent = title;
  $("fields").innerHTML = fields;
  $("formError").textContent = "";
  $("dialogActions").innerHTML = '<button type="button" id="cancelDialog">Cancel</button><button type="submit" class="primary">Save</button>';
  $("cancelDialog").onclick = () => $("dialog").close();
  submitHandler = fn;
  $("dialog").showModal();
}
function upsert(k, obj) {
  let i = db[k].findIndex((x) => x.id === obj.id);
  if (i < 0) db[k].push(obj);
  else db[k][i] = obj;
}
function remove(k, id) {
  db[k] = db[k].filter((x) => x.id !== id);
}
function ensure(cond, msg) {
  if (!cond) throw Error(msg);
}
function realDate(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(day(d));
}
function validLogDate(d, v) {
  ensure(realDate(d) && d <= today(), "Enter a valid date no later than today.");
  ensure(d >= v.startDate, "Date must be on or after the vehicle\u2019s starting date. Edit its starting date to include older records.");
}
function validReading(d, o, v, ignore = "") {
  validLogDate(d, v);
  ensure(Number.isInteger(o) && o >= 0, "Enter a whole, non-negative odometer reading.");
  let p = [{ date: v.startDate, odo: v.startOdo, id: "base" }, ...own("readings", v), ...own("services", v), ...own("expenses", v).filter(hasOdo)].filter((x) => x.id !== ignore);
  ensure(p.every((x) => x.date === d || (x.date < d ? num(x.odo) <= o : num(x.odo) >= o)) && o >= num(v.startOdo), "Odometer conflicts with other recorded dates or the starting mileage.");
}
function vehicleForm(id) {
  let x = db.vehicles.find((v) => v.id === id) || {};
  modal(id ? "Edit vehicle" : "Add vehicle", field("name", "Nickname (optional)", x.name, { full: true }) + int("year", "Year", x.year || "", { min: 1886, max: 2100 }) + field("make", "Make", x.make, { required: true }) + field("model", "Model", x.model, { required: true }) + field("trim", "Trim", x.trim) + field("engine", "Engine", x.engine) + field("vin", "VIN (optional)", x.vin) + dateField("startDate", "Tracking start date", x.startDate || today(), { required: true, max: today(), help: "Use the earliest date you want included in ownership cost calculations." }) + int("startOdo", "Starting / purchase odometer (mi)", x.startOdo ?? "", { required: true, help: "Baseline for distance and ownership costs." }) + int("currentOdo", "Current odometer (mi)", id ? odo(x) : "", { help: "Optional. If higher, adds a reading dated today." }) + int("annualMiles", "Expected annual miles", x.annualMiles ?? 12e3, { required: true, help: "Used until enough actual mileage history exists." }) + int("payPeriods", "Paychecks per year", x.payPeriods ?? 26, { required: true, min: 1, max: 366 }) + decimal("repairRate", "Repair reserve ($/mile)", x.repairRate ?? 0.03, { step: ".0001", required: true, help: "Adjust this estimate for unexpected repairs." }) + field("notes", "Specifications / notes", x.notes, { type: "textarea", full: true, help: "Oil grade, capacities, filters, tire size, etc." }), (f) => {
    ensure(f.make.trim() && f.model.trim(), "Make and model are required.");
    ensure(realDate(f.startDate) && f.startDate <= today(), "Invalid starting date.");
    let obj = { ...x, id: id || uid(), name: f.name.trim(), year: num(f.year) || null, make: f.make.trim(), model: f.model.trim(), trim: f.trim.trim(), engine: f.engine.trim(), vin: f.vin.trim(), startDate: f.startDate, startOdo: num(f.startOdo), annualMiles: num(f.annualMiles), payPeriods: num(f.payPeriods), repairRate: num(f.repairRate), notes: f.notes };
    if (id) {
      let all = ["readings", "services", "expenses", "funds"].flatMap((k) => own(k, x));
      ensure(all.every((r) => r.date >= obj.startDate) && (!x.historical || x.historical.asOf >= obj.startDate), "Starting date would exclude an existing record or historical balance.");
      ensure([...own("readings", x), ...own("services", x)].every((r) => num(r.odo) >= obj.startOdo), "Starting odometer cannot exceed an existing reading.");
    }
    let current = f.currentOdo === "" ? id ? odo(x) : obj.startOdo : num(f.currentOdo);
    let highest = id ? Math.max(obj.startOdo, odo(x)) : obj.startOdo;
    ensure(current >= highest, "Current odometer cannot be below recorded mileage. Edit an incorrect reading in Mileage first.");
    if (current > highest) {
      validReading(today(), current, obj);
      upsert("readings", { id: uid(), vid: obj.id, date: today(), odo: current, notes: "Current mileage from vehicle setup" });
    }
    upsert("vehicles", obj);
    db.active = obj.id;
    if (!id) tab = "garage";
  });
}
function readingForm(id, quick = false) {
  let v = vehicle(), r = own("readings", v).find((x) => x.id === id) || {};
  modal(id ? "Edit odometer reading" : "Log odometer reading", dateField("date", "Date", r.date || today(), { required: true, max: today() }) + int("odo", "Odometer (mi)", r.odo ?? odo(v), { required: true }) + field("notes", "Notes", r.notes, { full: true }), (f) => {
    validReading(f.date, num(f.odo), v, id);
    upsert("readings", { id: id || uid(), vid: v.id, date: f.date, odo: num(f.odo), notes: f.notes });
    tab = quick ? "garage" : "mileage";
  });
}
function planForm(id) {
  let v = vehicle(), p = own("plans", v).find((x) => x.id === id) || {};
  let hasLogs = id && own("services", v).some((s) => s.planId === id);
  modal(id ? "Edit maintenance schedule" : "Add maintenance schedule", field("name", "Service name", p.name, { required: true, full: true }) + int("intervalMiles", "Mileage interval (mi)", p.intervalMiles || "", { help: "Leave blank if time-only." }) + int("intervalMonths", "Time interval (months)", p.intervalMonths || "", { help: "Whichever interval comes first." }) + decimal("cost", "Estimated cost ($)", p.cost ?? "", { required: true, full: true }) + int("lastOdo", "Last service odometer", p.lastOdo ?? "", { help: "Leave blank if unknown. If higher than current mileage, you can update it when saving." }) + dateField("lastDate", "Last service date", p.lastDate || "", { max: today(), help: hasLogs ? "Newer linked service history overrides this baseline." : "Leave blank if unknown." }) + field("notes", "Part numbers / notes", p.notes, { type: "textarea", full: true }), (f) => {
    ensure(f.name.trim(), "Enter a service name.");
    ensure(num(f.intervalMiles) > 0 || num(f.intervalMonths) > 0, "Enter at least one positive interval.");
    ensure(!f.lastDate || realDate(f.lastDate) && f.lastDate <= today(), "Last service date is invalid.");
    if (f.lastOdo !== "" && num(f.lastOdo) > odo(v)) {
      ensure(confirm("Last service mileage is higher than the current odometer. Update current mileage to " + miles(f.lastOdo) + " (a minimum known reading) and save this reminder? You can enter the actual higher mileage later."), "Reminder not saved. Correct the odometer or last service mileage.");
      validReading(today(), num(f.lastOdo), v);
      upsert("readings", { id: uid(), vid: v.id, date: today(), odo: num(f.lastOdo), notes: "Minimum known mileage from reminder; update to actual mileage when available." });
    }
    upsert("plans", { id: id || uid(), vid: v.id, name: f.name.trim(), intervalMiles: num(f.intervalMiles), intervalMonths: num(f.intervalMonths), cost: num(f.cost), lastOdo: f.lastOdo === "" ? null : num(f.lastOdo), lastDate: f.lastDate, notes: f.notes });
    tab = "service";
    serviceFilter = "schedule";
  });
}
function serviceForm(id = "", planId = "") {
  let v = vehicle(), s = own("services", v).find((x) => x.id === id) || {}, plans = own("plans", v), p = plans.find((p2) => p2.id === (s.planId || planId));
  modal(id ? "Edit service record" : "Log maintenance or repair", field("planId", "Scheduled item (optional)", p?.id || "", { options: [["", "Unscheduled maintenance / repair"], ...plans.map((p2) => [p2.id, p2.name])], full: true }) + field("name", "Description", s.name || p?.name || "", { required: true, full: true }) + field("type", "Type", s.type || "Maintenance", { options: [["Maintenance", "Maintenance"], ["Repair", "Repair"]] }) + field("who", "Completed by", s.who || "DIY", { options: [["DIY", "DIY"], ["Shop", "Shop"], ["Other", "Other"]] }) + dateField("date", "Date", s.date || today(), { required: true, max: today() }) + int("odo", "Odometer (mi)", s.odo ?? odo(v), { required: true }) + decimal("cost", "Total paid ($)", s.cost ?? p?.cost ?? "", { required: true, full: true }) + check("funded", "Deduct this expense from the associated savings bucket (or repair reserve if unscheduled).", s.funded) + field("notes", "Parts, work performed, notes", s.notes, { type: "textarea", full: true }), (f) => {
    validReading(f.date, num(f.odo), v, id);
    ensure(f.name.trim(), "Enter a description.");
    if (!id) warnHistorical(v, f.date);
    upsert("services", { id: id || uid(), vid: v.id, planId: f.planId || null, name: f.name.trim(), type: f.type, who: f.who, date: f.date, odo: num(f.odo), cost: num(f.cost), funded: f.funded === "on", notes: f.notes, created: s.created || (new Date()).toISOString() });
    tab = "service";
    serviceFilter = "history";
  });
  const autoFilled = id ? {} : { name: p?.name ?? "", cost: p ? String(p.cost) : "", type: "Maintenance" };
  const fillIfUntouched = (key, value) => {
    const el = $("f_" + key);
    if (el.value === "" || el.value === autoFilled[key]) {
      el.value = value;
      autoFilled[key] = String(value);
    }
  };
  $("f_planId").addEventListener("change", (e) => {
    let plan = plans.find((p2) => p2.id === e.target.value);
    if (plan) {
      fillIfUntouched("name", plan.name);
      fillIfUntouched("cost", plan.cost);
      fillIfUntouched("type", "Maintenance");
    }
  });
}
function fuelForm(id = "") {
  const v = vehicle(), e = own("expenses", v).find((x) => x.id === id) || {}, others = fuelStats(v).fills.filter((x) => x.id !== id).sort((a, b) => b.date.localeCompare(a.date) || num(b.odo) - num(a.odo)), newest = others[0];
  const lastPpg = (type) => {
    const x = others.find((f) => fuelOf(f) === type);
    return x ? (num(x.amount) / num(x.gallons)).toFixed(3) : "";
  }, startType = id ? fuelOf(e) : newest ? fuelOf(newest) : "gasoline";
  modal(id ? "Edit fill-up" : "Log fill-up", field("fuel", "Fuel type", startType, { options: [["gasoline", "Gasoline"], ["e85", "E85 (flex fuel)"]], full: true }) + dateField("date", "Date", e.date || today(), { required: true, max: today() }) + int("odo", "Odometer (mi)", e.odo ?? "", { required: true, placeholder: "Now: " + Math.round(odo(v)).toLocaleString("en-US"), inputmode: "numeric" }) + field("gallons", "Gallons", e.gallons ?? "", { type: "number", min: 0, step: ".001", required: true, inputmode: "decimal" }) + decimal("amount", "Total paid ($)", e.amount ?? "", { required: true, inputmode: "decimal" }) + field("ppg", "Price per gallon ($)", e.gallons ? (num(e.amount) / num(e.gallons)).toFixed(3) : "", { type: "number", min: 0, step: ".001", full: true, inputmode: "decimal", placeholder: lastPpg(startType), help: "Fills in automatically from gallons and total, or enter this instead of the total." }) + check("full", "I filled the tank completely", id ? !!e.full : true) + check("skipped", "I skipped logging a fill-up before this one", !!e.skipped) + field("notes", "Notes (optional)", e.notes, { full: true }), (f) => {
    const odoValue = num(f.odo), gallons = num(f.gallons);
    validReading(f.date, odoValue, v, id);
    ensure(gallons > 0 && gallons <= 200, "Enter the gallons pumped (more than 0 and up to 200).");
    let amount = num(f.amount);
    if (!(amount > 0) && num(f.ppg) > 0) amount = Math.round(gallons * num(f.ppg) * 100) / 100;
    ensure(amount > 0, "Enter the total paid or the price per gallon.");
    if (!id) warnHistorical(v, f.date);
    upsert("expenses", { ...e, id: id || uid(), vid: v.id, date: f.date, category: "Fuel", name: e.name || "Fill-up", amount, gallons, fuel: f.fuel === "e85" ? "e85" : "gasoline", odo: odoValue, full: f.full === "on", skipped: f.skipped === "on", notes: f.notes });
    if (tab !== "costs") tab = "fuel";
  });
  const g = $("f_gallons"), a = $("f_amount"), p = $("f_ppg");
  let lastEdited = "amount";
  const sync = () => {
    const n = num(g.value);
    if (n <= 0) return;
    if (lastEdited === "ppg" && p.value !== "") a.value = (n * num(p.value)).toFixed(2);
    else if (a.value !== "") p.value = (num(a.value) / n).toFixed(3);
  };
  $("f_fuel").addEventListener("change", (ev) => {
    p.placeholder = lastPpg(ev.target.value);
  });
  g.addEventListener("input", sync);
  a.addEventListener("input", () => {
    lastEdited = "amount";
    sync();
  });
  p.addEventListener("input", () => {
    lastEdited = "ppg";
    sync();
  });
}
function expenseForm(id) {
  let v = vehicle(), e = own("expenses", v).find((x) => x.id === id) || {};
  modal(id ? "Edit expense" : "Add ownership expense", field("category", "Category", e.category || "Fuel", { options: categories.map((c) => [c, c]), full: true }) + field("name", "Description (optional)", e.name, { full: true }) + dateField("date", "Date", e.date || today(), { required: true, max: today() }) + decimal("amount", "Amount paid ($)", e.amount ?? "", { required: true }) + field("notes", "Notes", e.notes, { type: "textarea", full: true }), (f) => {
    validLogDate(f.date, v);
    if (!id) warnHistorical(v, f.date);
    upsert("expenses", { ...e, id: id || uid(), vid: v.id, date: f.date, category: f.category, name: f.name.trim(), amount: num(f.amount), notes: f.notes });
    tab = "costs";
  });
}
function fundSuggestions(v, bucket) {
  const a = annual(v).value, periods = num(v.payPeriods) || 26, out = [];
  const add = (label, value) => {
    value = Math.round(value * 100) / 100;
    if (Number.isFinite(value) && value !== 0) out.push({ label, value });
  };
  if (bucket === "repair") {
    const r = num(v.repairRate), bal = fundBalance(v, "repair");
    if (a > 0 && r > 0) {
      add("One paycheck", a / periods * r);
      add("One month", a / 12 * r);
    }
    if (bal > 0) add("Withdraw balance", -bal);
    return out;
  }
  const i = infos(v).find((x) => x.p.id === bucket);
  if (!i) return out;
  if (i.gap > 0) {
    add(i.over ? "Needed now" : "Remaining to goal", i.gap);
    if (!i.over && i.catchup !== null && a > 0) add("Recommended / paycheck", Math.min(i.gap, i.catchup * a / periods));
    if (!i.over && i.normal !== null && a > 0) add("Normal / paycheck", Math.min(i.gap, i.normal * a / periods));
  }
  return out;
}
function fundForm(id = "", bucket = "") {
  let v = vehicle(), f = own("funds", v).find((x) => x.id === id) || {}, plans = own("plans", v), options = [["repair", "Unexpected repairs"], ...plans.map((p) => [p.id, p.name])];
  if (f.bucket && !options.some(([b]) => b === f.bucket)) options.push([f.bucket, "Archived bucket"]);
  modal(id ? "Edit savings transaction" : "Record savings", field("bucket", "Savings bucket", f.bucket || bucket || "repair", { options, full: true }) + dateField("date", "Date", f.date || today(), { required: true, max: today() }) + decimal("amount", "Amount ($)", f.amount ?? "", { required: true, min: -9999999, help: "Positive = deposit. Negative = withdrawal / adjustment." }) + '<div class="field full"><label>Quick amounts</label><div class="chips" id="quickAmounts"></div><small>Tap a button to fill in a deposit, or type your own amount above. Use a minus sign to subtract.</small></div>' + field("notes", "Notes", f.notes, { full: true }), (x) => {
    validLogDate(x.date, v);
    ensure(num(x.amount) !== 0, "Enter a nonzero amount.");
    upsert("funds", { id: id || uid(), vid: v.id, bucket: x.bucket, date: x.date, amount: num(x.amount), notes: x.notes });
    tab = "savings";
  });
  const bucketEl = $("f_bucket"), amountEl = $("f_amount"), box = $("quickAmounts");
  const draw = () => {
    const list = fundSuggestions(v, bucketEl.value);
    box.innerHTML = list.length ? list.map((s) => `<button type="button" class="small" data-value="${s.value.toFixed(2)}">${esc(s.label)}: <b>${s.value < 0 ? "\u2212" : ""}${money(Math.abs(s.value))}</b></button>`).join("") : '<span class="sub">No suggested amounts for this bucket right now. Type an amount above.</span>';
  };
  bucketEl.addEventListener("change", draw);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-value]");
    if (!b) return;
    amountEl.value = b.dataset.value;
    amountEl.focus();
  });
  draw();
}
function download(name, content, type) {
  let url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2e3);
}
function exportCSV() {
  let rows = [["Vehicle", "Date", "Category", "Description", "Amount USD", "Odometer", "Notes", "Gallons", "Fuel type"]];
  for (let v of db.vehicles) {
    for (let s of own("services", v)) rows.push([vname(v), s.date, s.type, s.name, s.cost, s.odo, s.notes, "", ""]);
    for (let e of own("expenses", v)) rows.push([vname(v), e.date, e.category, e.name, e.amount, e.odo ?? "", e.notes, e.gallons ?? "", isFill(e) ? FUELS[fuelOf(e)] : ""]);
    for (let e of historicalItems(v)) rows.push([vname(v), e.date, e.category, e.name, e.amount, "", "Opening balance through date; not a dated transaction", "", ""]);
  }
  let cell = (x) => '"' + String(x ?? "").replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  download("my-garage-costs-" + today() + ".csv", rows.map((r) => r.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}
function del(kind, id) {
  let descriptions = { vehicles: "this vehicle and ALL its associated records", plans: "this schedule (linked service history and past fund transactions will be kept)", readings: "this odometer reading", services: "this service record (schedule, costs and savings will recalculate)", expenses: "this expense", funds: "this savings transaction" };
  if (!confirm("Delete " + descriptions[kind] + "?")) return;
  if (kind === "vehicles") {
    for (let k of ["readings", "plans", "services", "expenses", "funds"]) db[k] = db[k].filter((x) => x.vid !== id);
    if (db.active === id) db.active = null;
  }
  remove(kind, id);
  save();
  toast("Deleted");
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (b.dataset.fuelFilter) {
    fuelFilter = b.dataset.fuelFilter;
    render();
    return;
  }
  if (b.dataset.serviceFilter) {
    serviceFilter = b.dataset.serviceFilter;
    render();
    return;
  }
  let id = b.dataset.id || "", a = b.dataset.action;
  if (!a) return;
  let v = vehicle();
  switch (a) {
    case "cloudConfig":
      cloudConfigForm();
      break;
    case "cloudLogin":
      cloudLogin();
      break;
    case "cloudLogout":
      cloudLogout();
      break;
    case "cloudSync":
      cloudSync();
      break;
    case "cloudPull":
      cloudSync("pull");
      break;
    case "cloudPush":
      cloudSync("push");
      break;
    case "settings":
      tab = "settings";
      render();
      break;
    case "goGarage":
      tab = "garage";
      render();
      break;
    case "goService":
      tab = "service";
      serviceFilter = "schedule";
      render();
      break;
    case "addVehicle":
      vehicleForm();
      break;
    case "editVehicle":
      vehicleForm(id);
      break;
    case "selectVehicle":
      db.active = id;
      save();
      break;
    case "delVehicle":
      del("vehicles", id);
      break;
    case "quickReading":
      readingForm("", true);
      break;
    case "historical":
      historicalForm();
      break;
    case "addReading":
      readingForm();
      break;
    case "editReading":
      readingForm(id);
      break;
    case "delReading":
      del("readings", id);
      break;
    case "addPlan":
      planForm();
      break;
    case "editPlan":
      planForm(id);
      break;
    case "delPlan":
      del("plans", id);
      break;
    case "addService":
      serviceForm("", id);
      break;
    case "editService":
      serviceForm(id);
      break;
    case "delService":
      del("services", id);
      break;
    case "addExpense":
      expenseForm();
      break;
    case "addFuel":
      fuelForm();
      break;
    case "editFuel":
      fuelForm(id);
      break;
    case "delFuel":
      del("expenses", id);
      break;
    case "editExpense":
      isFill(db.expenses.find((x) => x.id === id) || {}) ? fuelForm(id) : expenseForm(id);
      break;
    case "delExpense":
      del("expenses", id);
      break;
    case "addFund":
      fundForm("", id);
      break;
    case "editFund":
      fundForm(id);
      break;
    case "delFund":
      del("funds", id);
      break;
    case "export":
      download("my-garage-backup-" + today() + ".json", JSON.stringify(db, null, 2), "application/json");
      toast("Backup exported");
      break;
    case "import":
      $("importFile").click();
      break;
    case "csv":
      exportCSV();
      break;
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "vehicleSelect") {
    db.active = e.target.value;
    save();
  }
  if (e.target.id === "costFilter") {
    costFilter = e.target.value;
    render();
  }
});
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!submitHandler) return;
  try {
    submitHandler(Object.fromEntries(new FormData(e.target)));
    $("dialog").close();
    save();
    if (!storageIssue) toast("Saved");
  } catch (err) {
    $("formError").textContent = err.message;
  }
});
$("closeDialog").onclick = () => $("dialog").close();
$("importFile").addEventListener("change", async (e) => {
  let f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    let data = JSON.parse(await f.text());
    validate(data);
    if (confirm("Replace all local garage records with this backup? Export the current data first if needed.")) {
      db = data;
      tab = "garage";
      save();
      toast("Backup imported");
    }
  } catch (err) {
    alert("Unable to import backup: " + err.message);
  }
});
const CLOUD_CONFIG = "my-garage-cloud-config-v1", CLOUD_META = "my-garage-cloud-meta-v1";
let cloud = { config: null, api: null, auth: null, user: null, ref: null, status: "Local only", busy: false, timer: null };
function readLocal(k) {
  try {
    return JSON.parse(localStorage.getItem(k) || "null");
  } catch {
    return null;
  }
}
function cloudStatus(s) {
  cloud.status = s;
  if (tab === "settings" && !$("dialog").open) render();
}
function cloudPanel() {
  return `<p style="margin:8px 0">${esc(cloud.status)}</p><div class="actions">${btn("Firebase setup", "cloudConfig", "", "small")}${cloud.config && !cloud.user ? btn("Sign in with Google", "cloudLogin", "", "primary small") : ""}${cloud.user ? btn("Sync now", "cloudSync", "", "primary small") + btn("Use cloud copy", "cloudPull", "", "small") + btn("Upload local copy", "cloudPush", "", "small") + btn("Sign out", "cloudLogout", "", "small") : ""}</div><p class="sub" style="margin-top:10px">${cloud.user ? "Automatic sync runs after edits and while online. If both devices changed, choose which copy to keep after exporting a backup." : "Optional: connect your own Firebase project. Your local data stays on this device until you explicitly upload it."}</p>`;
}
function cloudConfigForm() {
  modal("Firebase setup", field("config", "Firebase web app config (JSON)", cloud.config ? JSON.stringify(cloud.config, null, 2) : "", { type: "textarea", full: true, help: "Copy the JSON config from your Firebase project. See README for setup. Leave blank to disable cloud sync on this device." }), (f) => {
    let config = null;
    if (f.config.trim()) {
      config = JSON.parse(f.config);
      ensure(config && ["apiKey", "authDomain", "projectId", "appId"].every((k) => typeof config[k] === "string" && config[k]), "Config must include apiKey, authDomain, projectId and appId.");
    }
    ensure(confirm("Apply cloud settings and reload the app? Your local records will be kept."), "Setup cancelled.");
    if (config) localStorage.setItem(CLOUD_CONFIG, JSON.stringify(config));
    else localStorage.removeItem(CLOUD_CONFIG);
    setTimeout(() => location.reload(), 100);
  });
}
async function initCloud() {
  cloud.config = readLocal(CLOUD_CONFIG);
  if (!cloud.config) return;
  cloudStatus("Connecting to Firebase\u2026");
  try {
    const root = "https://www.gstatic.com/firebasejs/13.4.0/";
    let [app, auth, fire] = await Promise.all([import(root + "firebase-app.js"), import(root + "firebase-auth.js"), import(root + "firebase-firestore.js")]);
    let instance = app.initializeApp(cloud.config);
    cloud.api = { ...auth, ...fire };
    cloud.auth = auth.getAuth(instance);
    let store = fire.getFirestore(instance);
    cloud.store = store;
    auth.onAuthStateChanged(cloud.auth, (user) => {
      cloud.user = user;
      cloud.ref = user ? fire.doc(store, "garages", user.uid) : null;
      cloudStatus(user ? "Signed in as " + (user.email || "Google user") + " \xB7 checking sync" : "Ready to sign in");
      if (user) queueCloud(0);
    }, (e) => cloudStatus("Authentication error: " + e.message));
  } catch (e) {
    cloudStatus("Cloud unavailable: " + e.message + " (local data is safe)");
  }
}
async function cloudLogin() {
  if (!cloud.auth) {
    cloudStatus("Firebase is not ready. Check setup and connection.");
    return;
  }
  try {
    await cloud.api.signInWithPopup(cloud.auth, new cloud.api.GoogleAuthProvider());
  } catch (e) {
    cloudStatus("Sign-in failed: " + e.message + " Try the site in Chrome if the installed app blocks popups.");
  }
}
async function cloudLogout() {
  try {
    if (cloud.busy) throw Error("Sync is running; try again after it finishes.");
    await cloud.api.signOut(cloud.auth);
  } catch (e) {
    cloudStatus(e.message);
  }
}
function cloudKey() {
  return cloud.config.projectId + ":" + cloud.user.uid;
}
function getMeta() {
  let m = readLocal(CLOUD_META);
  return m?.[cloudKey()] || null;
}
function setMeta(rev, payload) {
  let m = readLocal(CLOUD_META) || {};
  m[cloudKey()] = { rev, payload };
  localStorage.setItem(CLOUD_META, JSON.stringify(m));
}
function snapshot() {
  return JSON.stringify({ ...db, active: null });
}
function queueCloud(delay = 1e3) {
  if (!cloud.user) return;
  clearTimeout(cloud.timer);
  cloud.timer = setTimeout(() => cloudSync(), delay);
}
async function cloudSync(mode = "auto") {
  if (!cloud.user || cloud.busy || $("dialog").open) return;
  if (!navigator.onLine) {
    cloudStatus("Offline \xB7 edits remain on this device");
    return;
  }
  cloud.busy = true;
  let ref = cloud.ref, key = cloudKey(), local = snapshot();
  try {
    let snap = await cloud.api.getDocFromServer(ref), remote = snap.exists() ? snap.data() : null, meta = getMeta(), remoteProblem = "";
    try {
      ensure(!remote || typeof remote.rev === "string" && typeof remote.payload === "string", "Cloud copy has an invalid format.");
      if (remote) validate(JSON.parse(remote.payload));
    } catch (err) {
      remoteProblem = err.message;
    }
    ensure(cloud.user && cloudKey() === key, "Account changed during sync.");
    if (remoteProblem && mode !== "push") throw Error(remoteProblem + " Choose Upload local copy to replace it.");
    if (mode === "auto") {
      if (remote && remote.payload === local) {
        setMeta(remote.rev, local);
        cloudStatus("Synced \xB7 " + (new Date()).toLocaleTimeString());
        return;
      }
      if (!meta) {
        cloudStatus(remote ? "First connection \xB7 choose Use cloud copy or Upload local copy after backing up." : "First connection \xB7 select Upload local copy to begin syncing.");
        return;
      }
      let localChanged = local !== meta.payload, remoteChanged = (remote?.rev || null) !== meta.rev;
      if (remoteChanged && localChanged) {
        cloudStatus("Conflict: both copies changed. Export a backup, then choose which copy to keep.");
        return;
      }
      if (remoteChanged && !remote) {
        cloudStatus("Cloud copy was removed. Choose Upload local copy to recreate it.");
        return;
      }
      if (remoteChanged) mode = "pull";
      else if (localChanged) mode = "push";
      else {
        cloudStatus("Synced \xB7 " + (new Date()).toLocaleTimeString());
        return;
      }
    } else if (mode === "pull") {
      ensure(remote, "No cloud copy exists yet. Upload your local copy first.");
      if (!confirm("Replace local records with the cloud copy? Export a JSON backup first.")) return;
    } else if (mode === "push" && remote) {
      if (!confirm((remoteProblem ? "The cloud copy is unreadable (" + remoteProblem + "). " : "") + "Replace the cloud copy with this device\u2019s records? Export backups on both devices first.")) return;
    }
    if (mode === "pull") {
      ensure(remote, "Cloud copy not found.");
      ensure(snapshot() === local && !$("dialog").open, "Local records changed during sync. Try again.");
      let data = JSON.parse(remote.payload);
      validate(data);
      data.active = data.vehicles.some((v) => v.id === db.active) ? db.active : data.vehicles[0]?.id || null;
      localStorage.setItem(KEY, JSON.stringify(data));
      db = data;
      setMeta(remote.rev, remote.payload);
      render();
    } else if (mode === "push") {
      ensure(new TextEncoder().encode(local).length < 85e4, "Cloud snapshot is too large (850 KB limit). Export JSON; local tracking still works.");
      let rev = uid(), expected = typeof remote?.rev === "string" ? remote.rev : null;
      await cloud.api.runTransaction(cloud.store, async (tx) => {
        let current = await tx.get(ref);
        let currentRev = current.exists() ? current.data().rev : null;
        if ((typeof currentRev === "string" ? currentRev : null) !== expected) throw Error("Cloud changed during upload. Sync again before replacing anything.");
        tx.set(ref, { rev, payload: local, updatedAt: cloud.api.serverTimestamp() });
      });
      setMeta(rev, local);
    }
    cloudStatus("Synced \xB7 " + (new Date()).toLocaleTimeString());
  } catch (e) {
    cloudStatus("Sync paused: " + e.message + " \xB7 local records remain available");
  } finally {
    cloud.busy = false;
  }
}
window.addEventListener("online", () => queueCloud(0));
window.addEventListener("focus", () => queueCloud(0));
setInterval(() => {
  if (!document.hidden) queueCloud(0);
}, 6e4);
window.addEventListener("storage", (e) => {
  if (e.key === KEY && e.newValue) {
    try {
      let parsed = JSON.parse(e.newValue);
      validate(parsed);
      db = parsed;
      render();
    } catch {
    }
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("dialog").open) render();
});
render();
initCloud();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("Offline setup:", e));
