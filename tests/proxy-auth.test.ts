import { describe, expect, it } from "vitest";
import {
  config,
  decideAuthProxyAction,
  isBypassedAuthPath,
} from "../src/proxy.js";

describe("Next.js 16 auth proxy route gating", () => {
  it("preserves /api/sync, /api/email, /api/checkin, and /auth/* routes without session redirection", () => {
    expect(isBypassedAuthPath("/api/sync")).toBe(true);
    expect(isBypassedAuthPath("/api/email")).toBe(true);
    expect(isBypassedAuthPath("/api/checkin")).toBe(true);
    expect(isBypassedAuthPath("/auth/signin")).toBe(true);
    expect(isBypassedAuthPath("/auth/refresh")).toBe(true);
    expect(isBypassedAuthPath("/auth/signout")).toBe(true);

    expect(decideAuthProxyAction("/api/sync", false)).toEqual({ action: "bypass" });
    expect(decideAuthProxyAction("/api/email", false)).toEqual({ action: "bypass" });
    expect(decideAuthProxyAction("/api/checkin", false)).toEqual({ action: "bypass" });
    expect(decideAuthProxyAction("/auth/signin", false)).toEqual({ action: "bypass" });

    // Confirm matcher negative-lookahead pattern excludes api/sync, api/email, api/checkin, and auth routes.
    const matcherPattern = config.matcher[0];
    expect(matcherPattern).toContain("api/sync");
    expect(matcherPattern).toContain("api/email");
    expect(matcherPattern).toContain("api/checkin");
    expect(matcherPattern).toContain("auth");
  });

  it("redirects unauthenticated browsers on protected pages to /sign-in", () => {
    expect(decideAuthProxyAction("/", false)).toEqual({
      action: "redirect",
      destination: "/sign-in",
    });
    expect(decideAuthProxyAction("/dashboard/participants", false)).toEqual({
      action: "redirect",
      destination: "/sign-in",
    });
  });

  it("allows authenticated browsers on protected pages and redirects away from /sign-in", () => {
    expect(decideAuthProxyAction("/", true)).toEqual({ action: "allow" });
    expect(decideAuthProxyAction("/sign-in", false)).toEqual({ action: "allow" });
    expect(decideAuthProxyAction("/sign-in", true)).toEqual({
      action: "redirect",
      destination: "/",
    });
  });
});
