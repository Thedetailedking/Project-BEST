// Canonical Convex entrypoint facade (contention-controlled per context/architecture.md).
export { listRecentSyncLogs, upsertParticipantsBatch } from "./sync.js";
export {
  bootstrapFirstSuperAdmin,
  isAuthenticated,
  refreshSession,
  signInWithEmailPassword,
  signOut,
} from "./auth.js";
export {
  getCurrentUser,
  getSetupStatus,
  listRecentAuditLogs,
  listUsers,
  provisionStaffUser,
  updateStaffUserAccess,
} from "./users.js";
export {
  exportParticipantsData,
  getDashboardSummary,
  getParticipantById,
  listParticipants,
} from "./participants.js";
