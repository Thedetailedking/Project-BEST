import { describe, expect, it } from "vitest";
import {
  ProvisionStaffFormSchema,
  categorizeAuditAction,
  computeStaffSummary,
  filterAuditLogs,
  mapStaffAdminError,
} from "../src/features/auth/staffAdmin.js";

describe("Staff admin & audit trail pure domain", () => {
  it("validates staff provisioning inputs against backend password and email policies", () => {
    const valid = ProvisionStaffFormSchema.safeParse({
      name: "  Chinwe Okafor  ",
      email: "  CHINWE@BEST.ORG ",
      role: "checkin_staff",
      password: "Strong-Staff-Password-99",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe("Chinwe Okafor");
      expect(valid.data.email).toBe("chinwe@best.org");
    }

    const shortPw = ProvisionStaffFormSchema.safeParse({
      name: "Test",
      email: "test@best.org",
      role: "admin",
      password: "short",
    });
    expect(shortPw.success).toBe(false);

    const paddedPw = ProvisionStaffFormSchema.safeParse({
      name: "Test",
      email: "test@best.org",
      role: "admin",
      password: " LeadingSpace123",
    });
    expect(paddedPw.success).toBe(false);
  });

  it("computes active staff counts, categorizes audit events, and filters logs cleanly", () => {
    const summary = computeStaffSummary([
      {
        _id: "u1",
        email: "root@best.org",
        name: "Root",
        role: "super_admin",
        status: "active",
        created_at: 100,
      },
      {
        _id: "u2",
        email: "desk@best.org",
        name: "Desk",
        role: "checkin_staff",
        status: "disabled",
        created_at: 200,
      },
    ]);
    expect(summary).toEqual({
      total: 2,
      active: 1,
      disabled: 1,
      super_admins: 1,
    });

    expect(categorizeAuditAction("user.provisioned")).toBe("users");
    expect(categorizeAuditAction("campaign.dispatched")).toBe("campaigns");
    expect(categorizeAuditAction("automation.updated")).toBe("automations");
    expect(categorizeAuditAction("attendance.reversed")).toBe("attendance");
    expect(categorizeAuditAction("sync.batch_failed")).toBe("sync");
    expect(categorizeAuditAction("workspace.backup_exported")).toBe("ops");

    const actors = new Map([["u1", { name: "Root Admin", email: "root@best.org" }]]);
    const logs = [
      {
        _id: "a1",
        actor_user_id: "u1",
        actor_role: "super_admin",
        action: "user.access_updated",
        target_type: "user",
        target_id: "u2",
        metadata: { next_status: "disabled" },
        created_at: 500,
      },
      {
        _id: "a2",
        actor_user_id: "u1",
        actor_role: "super_admin",
        action: "attendance.checked_in",
        target_type: "participant",
        target_id: "p1",
        created_at: 600,
      },
    ];

    expect(filterAuditLogs(logs, "", "users", actors)).toHaveLength(1);
    expect(filterAuditLogs(logs, "disabled", "all", actors)).toHaveLength(1);
    expect(filterAuditLogs(logs, "root admin", "attendance", actors)).toHaveLength(1);

    expect(
      mapStaffAdminError({ data: { code: "LAST_SUPER_ADMIN_PROTECTED" } }),
    ).toContain("final active Super Admin");
  });
});
