// Canonical Convex entrypoint facade (contention-controlled per context/architecture.md).
export { listRecentSyncLogs, upsertParticipantsBatch } from "./sync.js";
export {
  bootstrapFirstSuperAdmin,
  completePasswordReset,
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
export {
  ingestResendWebhook,
  requestPasswordReset,
  sendTestEmail,
} from "./email.js";
export {
  listEmailDashboard,
  setSuppressionStatus,
  upsertManualSuppression,
} from "./emailMutations.js";
export {
  dispatchCampaign,
  retryFailedCampaignRecipients,
  sendCampaignTestEmail,
} from "./campaigns.js";
export {
  deleteCampaignDraft,
  deleteTemplate,
  getCampaignDetails,
  listCampaignWorkspace,
  previewCampaignAudience,
  saveCampaignDraft,
  saveTemplate,
} from "./campaignsMutations.js";
export { runDueAutomationsNow } from "./automations.js";
export {
  deleteAutomation,
  listAutomationWorkspace,
  retryFailedAutomationExecutions,
  saveAutomation,
  saveEventSettings,
  setAutomationActive,
} from "./automationsMutations.js";
export {
  checkInParticipant,
  correctAttendanceRecord,
  createWalkInParticipant,
  findWalkInMatches,
  listCheckInRoster,
  retryWalkInWriteback,
} from "./checkin.js";
export { exportWorkspaceBackup, restoreWorkspaceBackup } from "./ops.js";
