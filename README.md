# My Garage v0.1

Personal, mobile-first vehicle maintenance tracker. No frameworks, dependencies, account or backend required. The application starts with an empty garage.

## Run on your desktop
Open `index.html` in a modern browser for a quick preview. Some browsers restrict storage for local files. For reliable testing, run `python -m http.server 8000` from this directory and open `http://localhost:8000`.

## Install on Android using GitHub Pages
1. Create a GitHub repository (e.g. `my-garage`). Upload all files in this folder to the repository root.
2. In repository Settings → Pages, choose Deploy from a branch, `main`, `/ (root)`, and Save.
3. Open the published HTTPS URL in Chrome on Android. Use Chrome's menu → Add to Home screen / Install app. Visit online once so the offline cache can initialize.
4. Open the same URL on your desktop. The app runs on both, but data is currently separate on each device.

## Start tracking
- Add a vehicle. Set tracking start date and odometer to a known point, and enter expected annual mileage and pay frequency.
- Add scheduled services with mileage and/or time intervals, last completion date/odometer, and estimated DIY cost. No manufacturer intervals are assumed.
- Log actual odometer readings and completed maintenance. Link a service to a schedule to reset its interval. Service costs automatically appear in Costs; don't enter them a second time.
- Record actual transfers into virtual maintenance buckets or the repair reserve. Check the savings deduction option when a service is paid from a bucket. This is bookkeeping, not a bank transfer.
- Export JSON periodically in Settings. Import replaces local records. Export costs to CSV to use in a spreadsheet.

## Calculation notes
- Current odometer is the highest recorded reading. Manual annual mileage is replaced by a first-to-latest odometer estimate after 30+ days with positive distance.
- Due date and mileage are based on the latest linked service, otherwise the initial service baseline. Due soon: 500 miles, 30 days, or 90% of an interval elapsed. Reminders appear in the app; no background push yet.
- Long-run reserve = estimated service cost / estimated miles per cycle, using the earlier interval; add the selected repair reserve per mile. Time deadlines are converted to estimated miles using annual mileage. Catch-up = remaining unfunded cost / estimated miles remaining. Paycheck = each catch-up rate × expected miles per paycheck (capped at each remaining funding gap), plus the repair reserve. Overdue shortfalls are displayed separately as amounts needed now. Items with missing estimates are flagged and excluded from catch-up totals.
- Operating cost per mile = recorded operating expenses / miles since tracking start. Loan payments and purchases are excluded from operating expenses and included in total cash outflow. No depreciation, interest breakout, or sale value is estimated yet. Savings deposits are not expenses.

## Limitations / next steps
LocalStorage is used in v0.1. Clearing browser data or uninstalling can remove data; export backups regularly. GitHub Pages hosts only the static app, not your records. Do not commit personal JSON backups or VINs to a public repository. The code is visible if hosted publicly. Firebase authentication and Firestore synchronization, background notifications, and more advanced cost reports are next-phase features, not active in this release. Offline app loading requires a successful first online visit to HTTPS or localhost. For updates, change the service worker cache version when shell assets change.
