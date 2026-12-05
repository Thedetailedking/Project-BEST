# Google Apps Script Sync Setup

1. Open your Google Sheet (`PROJECT BEST CONTACTS`) → **Extensions → Apps Script**.
2. Replace `Code.gs` with [Code.gs](./Code.gs) and (via **Project Settings → Show `appsscript.json`**) replace the manifest with [appsscript.json](./appsscript.json).
3. Under **Project Settings → Script Properties**, add:
   - `SYNC_ENDPOINT_URL`: `https://<your-deployed-app>/api/sync`
   - `SYNC_SHARED_SECRET`: exact 64-char hex secret configured in your server `.env` (`SYNC_SHARED_SECRET`)
   - `SHEET_NAME` *(optional)*: sheet tab name if you have multiple tabs (defaults to the first tab)
4. Reload the Google Sheet, authorize the script once, and use **B.E.S.T Sync → Full Resync Now** followed by **Install 2-Minute Trigger**.

> **Security Note:** Never store `SYNC_SHARED_SECRET` inside spreadsheet cells. Keep it strictly inside Apps Script **Script Properties** and server environment variables.
