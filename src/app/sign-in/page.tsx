"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { ConvexHttpClient } from "convex/browser";
import { useAuthActions } from "@convex-dev/auth/react";
import { AlertCircle, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeProvider";
import { authUsersApi } from "@/features/auth/convexRef";

function mapAuthError(code: string): string {
  switch (code) {
    case "INVALID_CREDENTIALS":
      return "Email or password did not match an active staff account.";
    case "ACCOUNT_DISABLED":
      return "This staff account is disabled. Contact a Super Admin to restore access.";
    case "RATE_LIMITED":
      return "Too many sign-in attempts. Wait a moment before trying again.";
    case "BOOTSTRAP_NOT_ALLOWED":
      return "Initial workspace setup is restricted to the configured INITIAL_SUPER_ADMIN_EMAIL while zero accounts exist.";
    case "INVALID_EMAIL":
      return "Enter a valid staff email address.";
    case "INVALID_NAME":
      return "Enter the Super Admin display name.";
    case "PASSWORD_TOO_SHORT":
      return "Password must be at least 8 characters long.";
    case "PASSWORD_TOO_LONG":
      return "Password must be 128 characters or fewer.";
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Remove leading or trailing spaces from your password.";
    case "PASSWORD_TOO_COMMON":
      return "Choose a less common password with mixed words or symbols.";
    default:
      return "Unable to complete sign-in. Check your credentials and try again.";
  }
}

export default function SignInPage() {
  const router = useRouter();
  const setupStatus = useQuery(authUsersApi.users.getSetupStatus, {});
  const { setSession } = useAuthActions();

  const [mode, setMode] = useState<"signin" | "bootstrap">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canBootstrap = setupStatus?.needsBootstrap === true;
  const activeMode = canBootstrap ? mode : "signin";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setPending(true);

    try {
      const proxy = new ConvexHttpClient("/auth/signin?path=", {
        skipConvexDeploymentUrlCheck: true,
      });

      const result =
        activeMode === "bootstrap"
          ? await proxy.mutation(authUsersApi.auth.bootstrapFirstSuperAdmin, {
              email,
              name,
              password,
            })
          : await proxy.mutation(authUsersApi.auth.signInWithEmailPassword, {
              email,
              password,
            });

      if (result.status === "complete") {
        await setSession(result.tokens);
        router.replace("/");
        router.refresh();
        return;
      }
      setErrorMessage(mapAuthError(result.userError.error));
    } catch {
      setErrorMessage(
        activeMode === "bootstrap"
          ? "Initial setup failed. Verify the email, name, and password strength and retry."
          : "Unable to complete sign-in. Check your credentials and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-svh flex-col bg-[var(--canvas)]">
      <header className="sticky top-0 z-40 border-b border-[var(--hairline)] bg-[var(--canvas)]/85 backdrop-blur-md">
        <div className="pb-circuit-hairline" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-4 md:px-8">
          <BrandMark />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-8 md:px-8">
        <section
          aria-labelledby="sign-in-heading"
          className="w-full max-w-[440px] rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-6 sm:p-8"
        >
          <div className="mb-6 flex flex-col gap-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.088em] text-[var(--muted)]">
              Staff Access Control
            </span>
            <h1
              id="sign-in-heading"
              className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-[-0.02em] text-[var(--ink)]"
            >
              {activeMode === "bootstrap"
                ? "Initialize Super Admin"
                : "Sign in to Event Hub"}
            </h1>
            <p className="text-sm leading-5 text-[var(--body)]">
              {activeMode === "bootstrap"
                ? "Create the initial Super Admin account to unlock staff provisioning and operations."
                : "Access is limited to provisioned PROJECT B.E.S.T staff accounts."}
            </p>
          </div>

          {canBootstrap && (
            <div
              role="tablist"
              aria-label="Account setup mode"
              className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === "signin"}
                onClick={() => {
                  setMode("signin");
                  setErrorMessage(null);
                }}
                className={`min-h-11 rounded-md text-xs font-medium transition-colors duration-150 ${
                  activeMode === "signin"
                    ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)]"
                    : "text-[var(--muted)]"
                }`}
              >
                Staff Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === "bootstrap"}
                onClick={() => {
                  setMode("bootstrap");
                  setErrorMessage(null);
                }}
                className={`min-h-11 rounded-md text-xs font-medium transition-colors duration-150 ${
                  activeMode === "bootstrap"
                    ? "border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)]"
                    : "text-[var(--muted)]"
                }`}
              >
                First-Time Setup
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            {activeMode === "bootstrap" && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="staff-name"
                  className="text-sm font-medium text-[var(--body)]"
                >
                  Full name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <input
                    id="staff-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    disabled={pending}
                    placeholder="Operations Lead"
                    className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] pr-3.5 pl-10 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="staff-email"
                className="text-sm font-medium text-[var(--body)]"
              >
                Work email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="staff-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={pending}
                  placeholder="staff@projectbest.org"
                  className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] pr-3.5 pl-10 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="staff-password"
                className="text-sm font-medium text-[var(--body)]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="staff-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    activeMode === "bootstrap" ? "new-password" : "current-password"
                  }
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={pending}
                  placeholder="Enter password"
                  className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] pr-12 pl-10 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-[var(--muted)] transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {errorMessage !== null && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 px-3.5 py-2.5 text-sm text-[var(--err)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pending}
              className="mt-1 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-medium text-[var(--on-primary)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--primary-hover)]"
            >
              {pending
                ? activeMode === "bootstrap"
                  ? "Creating Super Admin..."
                  : "Verifying session..."
                : activeMode === "bootstrap"
                  ? "Create Super Admin"
                  : "Sign in"}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-2 border-t border-[var(--hairline)] pt-4 text-xs text-[var(--muted)]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-warm)]" strokeWidth={1.75} aria-hidden="true" />
            <span>
              Server-enforced session tokens with immediate revocation on disabled accounts.
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
