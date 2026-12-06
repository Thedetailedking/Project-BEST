/**
 * B.E.S.T Event Hub — Google Apps Script Sync Client
 *
 * Configure Script Properties (Project Settings -> Script Properties):
 *   - SYNC_ENDPOINT_URL: https://<your-domain>/api/sync
 *   - SYNC_SHARED_SECRET: 64-char hex secret matching server SYNC_SHARED_SECRET
 *   - SHEET_NAME (optional): target tab name (defaults to first sheet)
 */

var BATCH_SIZE = 200;
var MAX_RETRIES = 3;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("B.E.S.T Sync")
    .addItem("Sync Changed Rows Now", "syncChangedRows")
    .addItem("Full Resync Now", "syncAllRows")
    .addItem("Sync Walk-ins to Sheet", "syncWalkInsToSheet")
    .addSeparator()
    .addItem("Install 5-Minute Auto Trigger", "installScheduledTrigger")
    .addToUi();
}

function syncWalkInsToSheet() {
  var props = PropertiesService.getScriptProperties();
  var endpoint = props.getProperty("SYNC_ENDPOINT_URL");
  var secret = props.getProperty("SYNC_SHARED_SECRET");
  if (!endpoint || !secret) {
    throw new Error("Missing SYNC_ENDPOINT_URL or SYNC_SHARED_SECRET in Script Properties.");
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var configuredTab = props.getProperty("SHEET_NAME");
  var sheet = configuredTab ? ss.getSheetByName(configuredTab) : ss.getSheets()[0];
  if (!sheet) {
    throw new Error("Target sheet not found.");
  }
  return syncWalkInsWriteback_(props, endpoint, secret, sheet);
}

function syncScheduled() {
  return runSync_("scheduled", false);
}

function syncChangedRows() {
  return runSync_("manual", false);
}

function syncAllRows() {
  return runSync_("manual", true);
}

function installScheduledTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === "syncScheduled") {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger("syncScheduled").timeBased().everyMinutes(5).create();
}

function runSync_(triggerType, forceFull) {
  var props = PropertiesService.getScriptProperties();
  var endpoint = props.getProperty("SYNC_ENDPOINT_URL");
  var secret = props.getProperty("SYNC_SHARED_SECRET");
  if (!endpoint || !secret) {
    throw new Error("Missing SYNC_ENDPOINT_URL or SYNC_SHARED_SECRET in Script Properties.");
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var configuredTab = props.getProperty("SHEET_NAME");
  var sheet = configuredTab ? ss.getSheetByName(configuredTab) : ss.getSheets()[0];
  if (!sheet) {
    throw new Error("Target sheet not found.");
  }

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return { skipped: true, reason: "No data rows found" };
  }

  var headers = values[0].map(function (h) {
    return String(h || "").trim();
  });

  var previousDigests = forceFull ? {} : loadDigestMap_(props);
  var nextDigests = forceFull ? {} : Object.assign({}, previousDigests);
  var rowsToPush = [];
  var batchRowKeys = [];

  for (var r = 1; r < values.length; r++) {
    var rowValues = values[r];
    var rowObj = {};
    var hasContent = false;

    for (var c = 0; c < headers.length; c++) {
      var header = headers[c];
      if (!header) continue;
      var cellStr = rowValues[c] === null || rowValues[c] === undefined ? "" : String(rowValues[c]).trim();
      if (cellStr.length > 0) {
        hasContent = true;
      }
      rowObj[header] = cellStr;
    }

    if (!hasContent) continue;

    var rowDigest = sha256Hex_(JSON.stringify(rowObj)).slice(0, 20);
    // Track content digests instead of sheet row numbers so row insertions/reorders stay idempotent.
    if (!forceFull && previousDigests[rowDigest]) {
      continue;
    }
    rowsToPush.push(rowObj);
    batchRowKeys.push(rowDigest);
  }

  if (rowsToPush.length === 0) {
    Logger.log("B.E.S.T Sync: 0 changed rows.");
    var writebackOnly = syncWalkInsWriteback_(props, endpoint, secret, sheet);
    return { ok: true, pushed: 0, walkins_written: writebackOnly.written };
  }

  var sheetName = sheet.getName();
  var initiator = Session.getActiveUser().getEmail() || "apps-script-trigger";
  var syncedAtMs = Date.now();
  var pushedTotal = 0;

  for (var start = 0; start < rowsToPush.length; start += BATCH_SIZE) {
    var batchRows = rowsToPush.slice(start, start + BATCH_SIZE);
    var batchDigests = batchRowKeys.slice(start, start + BATCH_SIZE);

    var payload = JSON.stringify({
      sheet_name: sheetName,
      trigger: triggerType,
      initiator: initiator,
      synced_at: syncedAtMs,
      rows: batchRows,
    });

    postSignedBatchWithRetry_(endpoint, secret, payload);

    for (var k = 0; k < batchDigests.length; k++) {
      nextDigests[batchDigests[k]] = syncedAtMs;
    }
    saveDigestMap_(props, nextDigests);
    pushedTotal += batchRows.length;
  }

  Logger.log("B.E.S.T Sync completed: pushed %s rows.", pushedTotal);
  var writebackSummary = syncWalkInsWriteback_(props, endpoint, secret, sheet);
  return { ok: true, pushed: pushedTotal, walkins_written: writebackSummary.written };
}

function resolveCheckinEndpoint_(syncEndpoint) {
  var props = PropertiesService.getScriptProperties();
  var explicit = props.getProperty("CHECKIN_ENDPOINT_URL");
  if (explicit) return explicit;
  return syncEndpoint.replace(/\/api\/sync\/?$/, "/api/checkin");
}

function syncWalkInsWriteback_(props, syncEndpoint, secret, sheet) {
  var checkinEndpoint = resolveCheckinEndpoint_(syncEndpoint);
  var pullPayload = JSON.stringify({ action: "pull_pending", limit: 50 });
  var pullRes = postSignedBatchWithRetry_(checkinEndpoint, secret, pullPayload);
  var items = (pullRes && pullRes.result && pullRes.result.items) || [];
  if (items.length === 0) {
    return { written: 0 };
  }

  var values = sheet.getDataRange().getValues();
  var headers = values.length > 0 ? values[0].map(function (h) { return String(h || "").trim(); }) : [];
  var idColIdx = findHeaderIndex_(headers, ["Registration ID", "sheet_id", "Participant ID", "ID"]);
  if (idColIdx === -1) {
    headers.push("Registration ID");
    idColIdx = headers.length - 1;
    sheet.getRange(1, idColIdx + 1).setValue("Registration ID");
  }

  var existingIds = {};
  for (var r = 1; r < values.length; r++) {
    var val = String(values[r][idColIdx] || "").trim();
    if (val) existingIds[val] = true;
  }

  var digestMap = loadDigestMap_(props);
  var ackResults = [];
  var written = 0;

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    try {
      if (!existingIds[item.sheet_id]) {
        var rowArray = buildWalkInSheetRow_(headers, item);
        sheet.appendRow(rowArray);
        existingIds[item.sheet_id] = true;
        var rowObj = {};
        for (var c = 0; c < headers.length; c++) {
          if (headers[c]) rowObj[headers[c]] = String(rowArray[c] || "").trim();
        }
        digestMap[sha256Hex_(JSON.stringify(rowObj)).slice(0, 20)] = Date.now();
        written += 1;
      }
      ackResults.push({ writeback_id: item.writeback_id, ok: true });
    } catch (err) {
      ackResults.push({
        writeback_id: item.writeback_id,
        ok: false,
        error: err && err.message ? String(err.message) : "Sheet append failed",
      });
    }
  }

  saveDigestMap_(props, digestMap);
  postSignedBatchWithRetry_(
    checkinEndpoint,
    secret,
    JSON.stringify({ action: "ack_writeback", results: ackResults }),
  );
  return { written: written };
}

function findHeaderIndex_(headers, aliases) {
  for (var a = 0; a < aliases.length; a++) {
    var target = aliases[a].toLowerCase();
    for (var i = 0; i < headers.length; i++) {
      if (String(headers[i] || "").trim().toLowerCase() === target) {
        return i;
      }
    }
  }
  return -1;
}

function buildWalkInSheetRow_(headers, item) {
  var row = new Array(headers.length);
  for (var i = 0; i < headers.length; i++) row[i] = "";

  var map = [
    [["Registration ID", "sheet_id", "Participant ID", "ID"], item.sheet_id],
    [["Full Name", "full_name", "Name"], item.full_name],
    [["First Name", "first_name", "Given Name"], item.first_name || ""],
    [["Last Name", "last_name", "Family Name", "Surname"], item.last_name || ""],
    [["E-mail 1 - Value", "Email", "email", "E-mail"], item.email || ""],
    [["Phone 1 - Value", "Phone", "phone", "Phone Number"], item.phone || ""],
    [["Organization Department", "Team", "Department", "team_department"], item.team_department || ""],
    [["Referrer", "Referral", "Referred By", "referrer"], item.referrer || ""],
    [["Registration Source", "registration_source", "Labels", "Source"], item.registration_source || "Walk-in Desk"],
    [["Registered At", "Timestamp", "registered_at", "Created At"], new Date(item.registered_at || Date.now()).toISOString()],
  ];

  for (var m = 0; m < map.length; m++) {
    var idx = findHeaderIndex_(headers, map[m][0]);
    if (idx !== -1 && row[idx] === "") {
      row[idx] = map[m][1];
    }
  }
  return row;
}

function postSignedBatchWithRetry_(endpoint, secret, rawBody) {
  for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    var timestampSec = String(Math.floor(Date.now() / 1000));
    var signature = "sha256=" + hmacSha256Hex_(timestampSec + "." + rawBody, secret);

    var response = UrlFetchApp.fetch(endpoint, {
      method: "post",
      contentType: "application/json",
      payload: rawBody,
      muteHttpExceptions: true,
      headers: {
        "x-sync-timestamp": timestampSec,
        "x-sync-signature": signature,
      },
    });

    var code = response.getResponseCode();
    if (code >= 200 && code < 300) {
      return JSON.parse(response.getContentText());
    }

    if (code >= 400 && code < 500 && code !== 429) {
      throw new Error("Sync rejected (" + code + "): " + response.getContentText());
    }

    if (attempt < MAX_RETRIES) {
      Utilities.sleep(Math.pow(2, attempt) * 500);
    } else {
      throw new Error("Sync failed after " + MAX_RETRIES + " attempts (" + code + "): " + response.getContentText());
    }
  }
}

function hmacSha256Hex_(message, secret) {
  var signatureBytes = Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8);
  return bytesToHex_(signatureBytes);
}

function sha256Hex_(message) {
  var digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, message, Utilities.Charset.UTF_8);
  return bytesToHex_(digestBytes);
}

function bytesToHex_(bytes) {
  return bytes
    .map(function (b) {
      var unsigned = b < 0 ? b + 256 : b;
      return ("0" + unsigned.toString(16)).slice(-2);
    })
    .join("");
}

function loadDigestMap_(props) {
  var raw = props.getProperty("ROW_DIGEST_MAP");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (e) {
    return {};
  }
}

function saveDigestMap_(props, digestMap) {
  // Keep property storage safely under Apps Script's 9 KB per-property limit.
  var keys = Object.keys(digestMap);
  if (keys.length > 180) {
    keys.sort(function (a, b) {
      return digestMap[b] - digestMap[a];
    });
    var trimmed = {};
    for (var i = 0; i < 180; i++) {
      trimmed[keys[i]] = digestMap[keys[i]];
    }
    props.setProperty("ROW_DIGEST_MAP", JSON.stringify(trimmed));
    return;
  }
  props.setProperty("ROW_DIGEST_MAP", JSON.stringify(digestMap));
}
