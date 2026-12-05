export type SyncAction = "create" | "update" | "skip_unchanged" | "skip_stale";

export interface ExistingSyncTarget {
  row_checksum: string;
  source_updated_at: number;
  origin: "sheet" | "walk_in";
}

export interface IncomingSyncTarget {
  row_checksum: string;
  source_updated_at: number;
}

export function decideSyncAction(
  existing: ExistingSyncTarget | null,
  incoming: IncomingSyncTarget,
): SyncAction {
  if (existing === null) {
    return "create";
  }

  // App-originated walk-ins must not be silently overwritten by Sheet imports; Phase 7 handles explicit write-back reconciliation.
  if (existing.origin === "walk_in") {
    return "skip_stale";
  }

  // Enforce Sync Integrity invariant: never overwrite newer Convex state with an older Sheet push.
  if (incoming.source_updated_at < existing.source_updated_at) {
    return "skip_stale";
  }

  if (existing.row_checksum === incoming.row_checksum) {
    return "skip_unchanged";
  }

  return "update";
}
