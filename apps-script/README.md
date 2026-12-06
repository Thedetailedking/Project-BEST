# Google Apps Script Sync Setup

1. Open your Google Sheet (`PROJECT BEST CONTACTS`) → **Extensions → Apps Script**.
2. Replace `Code.gs` with [Code.gs](./Code.gs) and (via **Project Settings → Show `appsscript.json`**) replace the manifest with [appsscript.json](./appsscript.json).
3. Under **Project Settings → Script Properties**, add:
   - `SYNC_ENDPOINT_URL`: `https://<your-deployed-app>/api/sync`
   - `SYNC_SHARED_SECRET`: exact 64-char hex secret configured in **both** your Next.js/Vercel environment variables and Convex environment variables (`npx convex env set SYNC_SHARED_SECRET <secret>`) for `/api/sync` and `/api/checkin` write-back verification
   - `SHEET_NAME` *(optional)*: sheet tab name if you have multiple tabs (defaults to the first tab)
   - `CHECKIN_ENDPOINT_URL` *(optional)*: defaults automatically from `SYNC_ENDPOINT_URL` by replacing `/api/sync` with `/api/checkin` for walk-in Sheet write-back
4. Reload the Google Sheet, authorize the script once, and use **B.E.S.T Sync → Full Resync Now** followed by **Install 5-Minute Auto Trigger** (uses Apps Script's supported 5-minute interval to stay safely within free consumer account runtime quotas). Walk-ins created at the check-in desk automatically write back to the Sheet during every sync cycle (or immediately via **B.E.S.T Sync → Sync Walk-ins to Sheet**).

> **Security Note:** Never store `SYNC_SHARED_SECRET` inside spreadsheet cells. Keep it strictly inside Apps Script **Script Properties** and server environment variables.
