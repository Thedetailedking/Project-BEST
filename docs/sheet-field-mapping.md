# Google Sheet → Convex Field Mapping Specification

> **Source Observation:** Derived from the live Sheet structure (`PROJECT BEST CONTACTS.csv` format) plus optional event-registration columns (`Timestamp`, `Referrer`, `Registration Source`, `Consent`). No real participant PII is stored in repository fixtures.

---

## 1. Observed Sheet Headers & Target Convex Mapping

| Google Sheet Header(s) | Convex Field (`participants`) | Normalization / Fallback Rule |
|---|---|---|
| `Registration ID` / `sheet_id` _(optional)_ | `sheet_id` | Use trimmed explicit ID if present; otherwise compute deterministic `checksum:<sha256>` from canonical row identity (`full_name` + `email`/`phone` + `Labels` / `registration_source`; `Notes` stays in `raw_fields` so note edits update existing records). Never rely solely on Sheet row numbers. |
| `First Name`, `Middle Name`, `Last Name` | `first_name`, `last_name`, `full_name` | Observed Sheets often place the entire name inside `First Name` (`"First Middle Last"`). Trim each part, join non-empty `[First Name, Middle Name, Last Name]` with single spaces for `full_name`, and collapse duplicate whitespace. |
| `E-mail 1 - Value` / `Email` | `email`, `normalized_email`, `email_status` | Trim raw string into `email`. Classify blank as `email_status: "missing"`. Classify placeholders (`nil`, `nill`, `none`, `n/a`, `na`, `no need`, `-`) and malformed addresses (`user@gmail`, `user@`, `user@gmailcom`, non-ASCII `?` placeholders) as `email_status: "invalid"`. Only valid emails populate `normalized_email` (lowercased). |
| `Phone 1 - Value` / `Phone` | `phone`, `normalized_phone` | Preserve trimmed raw string in `phone`. If cell contains multiple numbers separated by `/` or `,`, extract the first valid candidate; ignore placeholders (`Nill`) and scientific-notation artifacts (`2.34904E+12`) rather than fabricating digits; normalize Nigerian 10-digit numbers missing leading `0` (e.g., `8021378292` → `+2348021378292` or `08021378292` canonical E.164 `+234...` when 10–11 local digits). |
| `Organization Department` / `Department` | `team_department` | Optional trimmed string. |
| `Labels` / `Registration Source` | `registration_source` | Trimmed value (e.g., `"Imported on 05/12 1 ::: PROJECT BEST"`). |
| `Referrer` _(optional)_ | `referrer` | Optional trimmed string when present on Sheet. |
| `Timestamp` / `Registered At` / `Updated At` | `registered_at`, `source_updated_at` | Parse ISO/Sheet date to UTC epoch ms; `source_updated_at` defaults to batch `synced_at` when no per-row modified timestamp column exists. |
| `Consent` _(optional)_ | `consent_marketing` | Optional boolean (`true`/`yes`/`1` → `true`, `false`/`no`/`0` → `false`). |
| All other Sheet headers | `raw_fields` | Stored verbatim as `Record<string, string>` (empty values omitted) so unmapped columns are preserved without schema loss. |

---

## 2. Sync Integrity & Deduplication Rules

1. **Idempotency (`row_checksum`):** Every mapped row computes a canonical SHA-256 `row_checksum`. Re-syncing identical rows matches the existing `sheet_id` + `row_checksum` and increments `skipped_count` with zero DB writes.
2. **Stale-Write Protection:** Before updating an existing participant, Convex checks `incoming.source_updated_at >= existing.source_updated_at`. Older pushes are skipped rather than overwriting newer state. App-originated `walk_in` records (`origin === "walk_in"`) are never overwritten by Sheet imports unless explicitly reconciled.
3. **Duplicate Detection (No Auto-Merge):** Distinct rows sharing `normalized_email` or `normalized_phone` are **both preserved**; the newer row sets `possible_duplicate_of` pointing to the earlier match for admin review.
4. **Partial Batch Resilience:** Rows missing a usable `full_name` are recorded in `sync_logs.errors` (`failed_count++`) without failing valid rows in the same batch.

---

## 3. Future Phase 7 Write-Back Design Note
When **Phase 7 (Check-in & Walk-ins)** is implemented, check-in records and app-captured walk-ins will be stored in Convex first and written back via Apps Script to a dedicated Sheet tab (e.g. `Check-ins` / `Walk-ins`) rather than mutating existing contact rows in place.
