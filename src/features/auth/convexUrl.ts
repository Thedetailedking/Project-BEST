const PLACEHOLDER_CONVEX_URL = "https://placeholder.convex.cloud";

/**
 * Resolves a syntactically valid Convex deployment URL so static Next.js build
 * checks succeed in CI before a live deployment URL is injected.
 */
export function resolveConvexUrl(override?: string): string {
  const candidate =
    override ??
    process.env.NEXT_PUBLIC_CONVEX_URL ??
    process.env.CONVEX_URL ??
    "";
  const trimmed = candidate.trim();
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return PLACEHOLDER_CONVEX_URL;
}
