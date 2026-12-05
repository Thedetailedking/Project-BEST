import { describe, expect, it } from "vitest";
import {
  AuthorizationError,
  ROLE_PERMISSIONS,
  assertAuthorizedUser,
  assertValidUserMutation,
  extractJwtRoleClaims,
  hasPermission,
  normalizeAuthEmail,
  type AuthUserContext,
} from "../src/features/auth/rbac.js";

const superAdmin: AuthUserContext = {
  id: "u_super",
  email: "super@best.org",
  name: "Super Admin",
  role: "super_admin",
  status: "active",
};

const admin: AuthUserContext = {
  id: "u_admin",
  email: "admin@best.org",
  name: "Operations Admin",
  role: "admin",
  status: "active",
};

const checkinStaff: AuthUserContext = {
  id: "u_staff",
  email: "staff@best.org",
  name: "Floor Staff",
  role: "checkin_staff",
  status: "active",
};

describe("RBAC domain & authorization checks", () => {
  it("grants expected permissions per role", () => {
    expect(hasPermission("super_admin", "users:manage")).toBe(true);
    expect(hasPermission("super_admin", "audit:read")).toBe(true);

    expect(hasPermission("admin", "campaigns:manage")).toBe(true);
    expect(hasPermission("admin", "participants:export")).toBe(true);
    expect(hasPermission("admin", "users:manage")).toBe(false);
    expect(hasPermission("admin", "audit:read")).toBe(false);

    expect(hasPermission("checkin_staff", "attendance:checkin")).toBe(true);
    expect(hasPermission("checkin_staff", "walkin:create")).toBe(true);
    expect(hasPermission("checkin_staff", "campaigns:manage")).toBe(false);
    expect(hasPermission("checkin_staff", "participants:export")).toBe(false);
    expect(ROLE_PERMISSIONS.checkin_staff).toEqual([
      "participants:read_minimal",
      "attendance:checkin",
      "walkin:create",
    ]);
  });

  it("rejects unauthenticated, disabled, and insufficient-role callers", () => {
    expect(() => assertAuthorizedUser(null, "attendance:checkin")).toThrowError(
      AuthorizationError,
    );
    try {
      assertAuthorizedUser(null, "attendance:checkin");
    } catch (error) {
      expect((error as AuthorizationError).code).toBe("UNAUTHENTICATED");
      expect((error as AuthorizationError).statusCode).toBe(401);
    }

    const disabledAdmin: AuthUserContext = { ...admin, status: "disabled" };
    try {
      assertAuthorizedUser(disabledAdmin, "participants:read");
      expect.unreachable();
    } catch (error) {
      expect((error as AuthorizationError).code).toBe("ACCOUNT_DISABLED");
      expect((error as AuthorizationError).statusCode).toBe(403);
    }

    try {
      assertAuthorizedUser(checkinStaff, "users:manage");
      expect.unreachable();
    } catch (error) {
      expect((error as AuthorizationError).code).toBe("FORBIDDEN");
      expect((error as AuthorizationError).statusCode).toBe(403);
    }

    const verified = assertAuthorizedUser(admin, "campaigns:manage");
    expect(verified.id).toBe("u_admin");
  });

  it("validates JWT role claims safely and rejects malformed claims", () => {
    expect(
      extractJwtRoleClaims({
        subject: "session_123",
        role: "admin",
        status: "active",
      }),
    ).toEqual({
      subject: "session_123",
      role: "admin",
      status: "active",
    });

    expect(
      extractJwtRoleClaims({
        subject: "session_123",
        role: "owner",
        status: "active",
      }),
    ).toEqual({
      subject: null,
      role: null,
      status: null,
    });

    expect(extractJwtRoleClaims(null)).toEqual({
      subject: null,
      role: null,
      status: null,
    });
  });

  it("normalizes valid auth emails and rejects invalid emails", () => {
    expect(normalizeAuthEmail("  Admin@Best.ORG ")).toBe("admin@best.org");
    expect(normalizeAuthEmail("not-an-email")).toBeNull();
    expect(normalizeAuthEmail("")).toBeNull();
  });

  it("protects the final active super_admin from demotion or disablement", () => {
    expect(() =>
      assertValidUserMutation({
        actor: superAdmin,
        target: superAdmin,
        nextRole: "admin",
        nextStatus: "active",
        activeSuperAdminCount: 1,
      }),
    ).toThrowError(AuthorizationError);

    expect(() =>
      assertValidUserMutation({
        actor: superAdmin,
        target: superAdmin,
        nextRole: "super_admin",
        nextStatus: "disabled",
        activeSuperAdminCount: 1,
      }),
    ).toThrowError(AuthorizationError);

    expect(() =>
      assertValidUserMutation({
        actor: superAdmin,
        target: superAdmin,
        nextRole: "admin",
        nextStatus: "active",
        activeSuperAdminCount: 2,
      }),
    ).not.toThrow();
  });
});
