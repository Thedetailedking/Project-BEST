import type { NextRequest } from "next/server";
import {
  convexAuthNextjsProxy,
  nextjsProxyRedirect,
} from "./features/auth/authServer";

export type ProxyRouteDecision =
  | { action: "bypass" }
  | { action: "redirect"; destination: "/sign-in" | "/" }
  | { action: "allow" };

const PUBLIC_PASSTHROUGH_PREFIXES = [
  "/api/sync",
  "/api/email",
  "/api/checkin",
  "/auth/",
  "/_next/",
  "/favicon.ico",
];

export function isBypassedAuthPath(pathname: string): boolean {
  return PUBLIC_PASSTHROUGH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix),
  );
}

/**
 * Pure routing decision seam for Next.js 16 proxy so unit tests can verify
 * `/api/sync` preservation, unauthenticated protection, and `/sign-in` redirects.
 */
export function decideAuthProxyAction(
  pathname: string,
  isAuthenticated: boolean,
): ProxyRouteDecision {
  if (isBypassedAuthPath(pathname)) {
    return { action: "bypass" };
  }
  if (pathname === "/sign-in") {
    return isAuthenticated
      ? { action: "redirect", destination: "/" }
      : { action: "allow" };
  }
  return isAuthenticated
    ? { action: "allow" }
    : { action: "redirect", destination: "/sign-in" };
}

export const proxy = convexAuthNextjsProxy(async (request: NextRequest, ctx) => {
  const { pathname } = request.nextUrl;
  if (isBypassedAuthPath(pathname)) {
    return undefined;
  }

  const authenticated = await ctx.isAuthenticated();
  const decision = decideAuthProxyAction(pathname, authenticated);
  if (decision.action === "redirect") {
    return nextjsProxyRedirect(request, decision.destination);
  }
  return undefined;
});

export const config = {
  // Exclude HMAC-signed /api/sync, /api/checkin, and /api/email webhooks, auth endpoints, and static Next.js assets from browser session gating.
  matcher: ["/((?!api/sync|api/email|api/checkin|auth|_next/static|_next/image|favicon.ico).*)"],
};
