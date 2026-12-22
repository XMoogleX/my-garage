# My Garage v0.4.1

Mobile-first personal vehicle tracker. No subscription or account required for local use. Optional Firebase sync is disabled until configured.

## Upgrade from v0.1 (IMPORTANT)
1. On your phone, open the existing app → Settings → Export JSON. Keep the backup outside the repository. If desktop has separate records, export those too.
2. Extract this ZIP. In the **existing** GitHub repository, replace the files at the same paths with these files, and add the two new files `app.js` and `style.css` next to `index.html` (the app code and styles used to be inline). Do not create a new repository or change the site address. Commit the changes. The Firestore rules file is a reference for Firebase setup, not something GitHub Pages executes.
3. Open your existing site online in Chrome. Refresh and close/reopen the installed app to let the updated service worker activate. Settings (bottom of the page) or the desktop sidebar should show v0.4.1. Do not clear browser storage or uninstall to force an update.
4. Confirm your vehicles, readings, schedules, services, expenses, and savings are still present. Version 0.2 uses the same localStorage key and backup schema (version 1). If necessary, import your saved JSON backup via Settings; import replaces local records.

## What's new in v0.4.1
- **Fixed how flex-fuel tanks are attributed.** A refill only replaces the fuel the last tank burned, so a tank now counts toward the fuel it was driven on: the fuel from the fill-up that started it. Example: E85, E85, then Gasoline gives two measured E85 tanks, because the miles before the gasoline fill-up were driven entirely on E85.
- The first tank after a switch is a blend of both fuels and is still left out (marked "Mixed fuels"). A partial fill of the other fuel inside a tank also makes it a blend.
- Cost per mile for a tank uses the price of the fuel that was actually burned, not the price of the refill.
- History rows show which fuel an MPG figure belongs to (for example "33.3 MPG on E85"), and each fuel's view includes the tanks driven on it.

## What's new in v0.4.0
- **Flex fuel (Gasoline / E85):** every fill-up now has a Fuel type. The form defaults to the type you used last, and the price-per-gallon hint follows the type you pick.
- **MPG and cost are tracked separately for each fuel.** If you have used both, the Fuel tab gets All fuels / Gasoline / E85 buttons. All fuels shows a Gasoline vs E85 comparison (MPG, cost per mile, average price per gallon, and how E85 compares). Each fuel's own view shows its average, last tank, cost per mile and MPG chart, with just that fuel's history.
- **Mixed tanks are left out.** A tank counts toward the fuel it was driven on. The first tank after a switch is a blend and is left out of the per-fuel numbers.
- Costs rows show an E85 tag, and the CSV export has a new Fuel type column.
- No migration needed: older fill-ups have no fuel type and count as Gasoline. Backups from earlier versions import fine, and the backup schema is still version 1. If you only ever log one fuel type, the Fuel tab looks as it did before.

## What's new in v0.3.3
- **Deposit buttons** in Savings → Record savings, under the Amount box. Maintenance items: **Remaining to goal** (or **Needed now** when overdue), **Recommended / paycheck** and **Normal / paycheck**, matching the figures on the bucket card. Unexpected repairs: **One paycheck**, **One month** at your reserve rate, and **Withdraw balance**. You can always type your own amount, and use a minus sign to subtract. Fully funded items show no buttons.

## What's new in v0.3.1
- Fixed: editing a vehicle from Savings (Change rate or Edit assumptions) no longer jumps to the Garage tab. You stay where you were. Adding a new vehicle still opens the Garage.
- Superseded in v0.3.3: the Record savings buttons were simplified (see above).

## What's new in v0.3.0
- **Fuel tab:** log fill-ups (date, odometer, gallons, total paid or price per gallon). Gallons, total and price per gallon calculate each other as you type.
- **Fuel economy:** MPG is measured between full tanks, using the gallons added since the earlier full fill-up. The first full fill-up is only a starting point, partial fills count toward the next full one, and "I skipped logging a fill-up" restarts measuring so a gap is never counted. Shows average MPG, last tank, fuel cost per mile, average price per gallon, an MPG-by-tank chart and a per-fill-up history. Unusual results are flagged so typos are easy to spot.
- **Quick log** card on the Garage tab: Fill-up, Service / repair and Odometer are one tap away.
- Fill-ups are stored as Fuel expenses, so Costs totals, cost per mile and the CSV export include them with no double entry. They also count as odometer readings. The CSV has a new Gallons column.
- No data migration: the backup schema is still version 1. Existing Fuel expenses without gallons keep working as plain costs and are not used for MPG. Historical gallons remain reference-only. Backups made by older versions import fine.

## What's new in v0.2.2
- Log service: choosing a scheduled item no longer overwrites a description or cost you already typed. It only fills fields that are empty or still hold the previous auto-filled value, and it never changes an existing record when editing.

## What's new in v0.2.1
- Code is split into `index.html`, `app.js` and `style.css` and reformatted so it is reviewable.
- If saved data on the device cannot be read (damaged, or written by a newer version), a raw copy is now kept under the browser storage key `my-garage-v1-unreadable` before anything can overwrite it, and a notice explains what happened.
- **Upload local copy** now works even when the cloud copy is unreadable, instead of pausing forever.
- Backup import, cloud download and startup now check that dates and numbers in every record are well formed, and the months-interval field is escaped when displayed.
- The version is shown in Settings so you can confirm an update on a phone.

## What's new in v0.2
- Separate starting/purchase odometer and current odometer in vehicle setup; entering a higher current reading records it today. Existing records remain unchanged. Correct mistaken high readings in Mileage rather than lowering the current odometer in the vehicle form.
- Garage → Update mileage records an odometer reading without leaving the dashboard.
- When creating a reminder with a last-service mileage above the known odometer, confirm the minimum known mileage update (or cancel and enter your actual current reading). This does not create a paid service entry. Historical services can be logged at their original dates if consistent with existing odometer history.
- Savings shows normal and catch-up rates, normal paycheck savings, additional catch-up or below-normal amount, and recommended deposit. Immediate overdue shortfalls remain separate. Fully funded items require no further contributions until service is logged.
- Costs → Historical balances stores per-category totals and optional fuel gallons through a chosen date, separate from transactions. Only enter costs not already recorded; totals are included in lifetime cash outflow and operating cost as applicable, and exported with an opening balance label. No individual historical transaction or MPG is inferred. Record existing savings using Savings → Add / adjust funds for each bucket.
- Loan interest can be recorded separately, but don't include the same interest both as loan payment and as loan interest. Operating cost excludes loan payments, separately recorded loan interest and purchases.

## Optional phone + desktop synchronization
You need your own Firebase project and a Google account. No private service-account key is needed. This is a personal-use snapshot sync implementation, not a multi-user database.

1. Open https://console.firebase.google.com/ and create a project. You can leave Google Analytics off. Use the Spark plan for personal use if it meets your usage limits.
2. Project settings → General → Your apps → Add app → Web (`</>`). Register a web app. Copy the Firebase web config values. Do not add Admin SDK credentials.
3. Build → Authentication → Get started → Sign-in method → Google → Enable, choose support email, Save. Under Authentication → Settings → Authorized domains, add your GitHub Pages host (e.g. `yourusername.github.io`, no path or https prefix). Use the normal Chrome browser if a sign-in popup is blocked in the installed app.
4. Build → Firestore Database → Create database (Standard edition, production mode). Pick a region. In Firestore → Rules, replace the default rules with the contents of `firestore.rules` and Publish. These rules only permit a signed-in user to access their own UID's garage document. Never enable unrestricted public read/write access.
5. In the app on your phone: Garage → Settings → Firebase setup. Paste the web config as **valid JSON** (double-quoted property names and values, no `const firebaseConfig =` or semicolon). Example shape, replace every placeholder with your own Firebase values:

```json
{
  "apiKey": "YOUR_API_KEY",
  "authDomain": "YOUR_PROJECT.firebaseapp.com",
  "projectId": "YOUR_PROJECT",
  "appId": "YOUR_APP_ID",
  "messagingSenderId": "YOUR_SENDER_ID",
  "storageBucket": "YOUR_STORAGE_BUCKET"
}
```

6. Save and allow the page to reload. Open Settings, select Sign in with Google. On the phone containing your real records, select **Upload local copy**. Wait for the app to report Synced before setting up the second device.
7. On the desktop, use the same app URL, same Firebase config, and same Google account. Export any separate desktop records first. Select **Use cloud copy** to load the phone's records. The app never automatically chooses between different copies on first connection.
8. After the initial setup, sync runs after changes, when the app regains focus or internet connectivity, and roughly every minute while it is visible and online. Sync now checks immediately. Offline edits remain local until a connection is available. If both devices made independent edits, the app pauses with a conflict warning rather than merging or silently replacing records. Export both copies first, then choose which copy to keep. There is no automatic record-by-record merge. You can always keep using the app without sync.

The cloud snapshot uses a single Firestore document under `garages/{uid}`, with a revision check inside a transaction. It is capped at 850 KB of JSON; local tracking is not capped by that cloud limit. Export regular backups. The cloud service is optional and its quotas and pricing are controlled by Firebase. Local data remains on the device after signing out; do not enable sync on a shared device. Do not upload your actual backup JSON or VINs to GitHub.

Firebase references: https://firebase.google.com/docs/web/setup ; https://firebase.google.com/docs/auth/web/google-signin ; https://firebase.google.com/docs/firestore/security/get-started ; https://firebase.google.com/docs/firestore/manage-data/transactions

## Calculations and limitations
- Annual mileage uses the manual estimate until the first-to-latest mileage history spans at least 30 days with positive distance. Then the observed annualized distance is used. Current odometer is the highest recorded reading.
- Due date and mileage use the latest linked service or initial last-service baseline. Due soon: 500 miles, 30 days, or 90% elapsed. Reminders appear inside the app only; background push notifications are planned for a later release.
- Normal reserve = estimated service cost / estimated miles per cycle. Catch-up = unfunded cost / estimated remaining miles, using the earlier mileage or time deadline. Paycheck deposits are capped at the remaining funding gap. Repair reserve is added separately. Overdue unfunded amounts are shown as needed now.
- Operating cost per mile includes recorded operating costs and historical operating balances divided by miles since tracking start. No depreciation is estimated. Savings deposits are not expenses; a service is counted once, even if paid from savings.
- Offline shell requires first successful online HTTPS visit. LocalStorage can be lost if browser data is cleared. Browser tests used an embedded HTML harness with simulated storage because normal navigation is blocked in the test environment. Live Firebase sign-in, production Firestore rules deployment and Android offline installation require device testing.
