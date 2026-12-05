# B.E.S.T Event Hub — Library & Provider Guidance

Answers what external libraries and providers **B.E.S.T Event Hub** uses, and what rules apply when integrating or adding dependencies.

---

## 1. Approved Stack Packages

| Package | Role in Project | Documentation Reference |
|---|---|---|
| `next` (`16.5.0`) | React framework with App Router & `src/proxy.ts` | https://nextjs.org/docs |
| `react` / `react-dom` (`19.3.1`) | React UI runtime | https://react.dev |
| `convex` (`^1.51.1`) | Serverless backend and database | https://docs.convex.dev |
| `@convex-dev/auth` (`2.1.0`) | Component-based Convex Auth (`auth` + `authPassword` + `@convex-dev/auth/ssr/nextjs`) | https://github.com/convex-dev/auth |
| `zod` (`^4.6.7`) | Runtime schema validation | https://zod.dev |
| `tailwindcss` (`4.3.5` + `@tailwindcss/postcss`) | Utility‑first CSS v4 framework | https://tailwindcss.com/docs |
| `@headlessui/react` (`2.2.10`) | Accessible custom UI primitives (zero native controls) | https://headlessui.com |
| `lucide-react` (`1.88.0`) | Consistent line icon set | https://lucide.dev |
| `resend` | Send emails via Resend (Phase 4+) | https://resend.com/docs |

> **Verify Before Installing (Self-Healing Rule):** Treat the package names above as **suggested starting packages**, not unverified literals. Before installing any package for the first time (Phase 1 scaffold or any new integration), check the live package registry or official documentation to confirm the exact current official package name, install command, and recommended setup. If a package was renamed, deprecated, or replaced by a newer official SDK, install the current official package and update this table in `context/library-docs.md` in the same task. Do not swap core vendor/stack choices (e.g., database, auth, or hosting provider) without an explicit user decision.

## 2. Provider Adapter Boundaries
- **Google Sheets** → keep provider-specific SDK payloads inside `src/app/api/sync/route.ts` so domain code depends on project-owned interfaces.
- **Resend** → keep provider-specific SDK payloads inside `src/app/api/email/route.ts` so domain code depends on project-owned interfaces.
- **Vercel** → keep provider-specific SDK payloads inside `vercel.json` so domain code depends on project-owned interfaces.

## 3. Companion Agent Skills

| Skill | Install Command | Purpose |
|---|---|---|
| **Graphify** | `npx skills add safishamsi/graphify` | Zero-credit AST knowledge graph |
| **Ponytail** | `npx skills add DietrichGebert/ponytail` | Feature behavior memory |

## 4. Dependency Policy (Before Adding Any Package)
1. Check whether the language standard library or an already-installed package solves the problem cleanly.
2. Confirm the dependency is genuinely necessary (never add packages for trivial 10-line helpers).
3. Verify compatibility with **Next.js** and current stable release docs.
4. Surface new production dependencies in the `/architect` blueprint for approval before installing.

## 5. Version & Documentation Accuracy Policy
- Do **not** copy outdated API signatures, config flags, legacy filenames, or package versions from old tutorials or unverified model memory.
- When an implementation depends on external SDK behavior or framework conventions, verify against the installed package types/docs or current official documentation first.
- Whenever you discover an outdated package name, config filename, or framework convention in `context/library-docs.md`, `context/architecture.md`, or `context/build-plan.md`, heal the owning `context/` file in the same wave so future agent turns stay current.
