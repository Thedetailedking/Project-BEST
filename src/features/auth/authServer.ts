import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { setupConvexAuthNextjs } from "@convex-dev/auth/ssr/nextjs";
import { authUsersApi } from "./convexRef";
import { resolveConvexUrl } from "./convexUrl";

const convexUrl = resolveConvexUrl();
const isSecureCookie = process.env.NODE_ENV === "production";

export const authHandlers = setupConvexAuthServer({
  convexUrl,
  refreshSession: authUsersApi.auth.refreshSession,
  signOut: authUsersApi.auth.signOut,
  signIn: [
    authUsersApi.auth.signInWithEmailPassword,
    authUsersApi.auth.bootstrapFirstSuperAdmin,
  ],
  cookieOptions: {
    secure: isSecureCookie,
  },
});

export const {
  convexAuthNextjsProxy,
  nextjsProxyRedirect,
  convexAuthNextjsAccessToken,
  isAuthenticatedNextjs,
  ConvexAuthNextjsServerProvider,
} = setupConvexAuthNextjs({
  convexUrl,
  refreshSession: authUsersApi.auth.refreshSession,
  isAuthenticated: authUsersApi.auth.isAuthenticated,
  cookieOptions: {
    secure: isSecureCookie,
  },
});
