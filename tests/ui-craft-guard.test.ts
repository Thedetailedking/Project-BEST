import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function collectUiFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...collectUiFiles(fullPath));
    } else if (fullPath.endsWith(".tsx") || fullPath.endsWith(".ts")) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("UI craft structural guard (context/ui-rules.md)", () => {
  it("forbids invalid transition-[...,colors], transition-all, scale-0, ease-in, and native select/dialogs", () => {
    const uiFiles = [
      ...collectUiFiles(join(process.cwd(), "src", "app")),
      ...collectUiFiles(join(process.cwd(), "src", "components")),
    ];
    expect(uiFiles.length).toBeGreaterThan(0);

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      {
        label: "invalid Tailwind arbitrary transition property 'colors'",
        regex: /transition-\[[^\]]*\bcolors\b[^\]]*\]/,
      },
      {
        label: "width/height transition (animate transform/scaleX instead)",
        regex: /transition-\[[^\]]*\b(?:width|height)\b[^\]]*\]/,
      },
      { label: "transition-all", regex: /\btransition-all\b/ },
      { label: "scale-0 entrance", regex: /\bscale-0\b/ },
      { label: "ease-in timing", regex: /\bease-in\b(?!-out)/ },
      { label: "native <select>", regex: /<select[\s>]/ },
      { label: "native window dialog", regex: /\bwindow\.(alert|confirm|prompt)\s*\(/ },
    ];

    for (const file of uiFiles) {
      const source = readFileSync(file, "utf8");
      for (const { label, regex } of forbiddenPatterns) {
        expect(source, `${file} must not contain ${label}`).not.toMatch(regex);
      }
      // Inline <span> elements ignore overflow:hidden ellipsis unless block/inline-block is applied.
      expect(
        source,
        `${file} must not apply truncate on an inline <span> without block/inline-block`,
      ).not.toMatch(/<span[^>]*className="(?![^"]*\b(?:inline-)?block\b)[^"]*\btruncate\b[^"]*"/);
    }

    const globalsCss = readFileSync(
      join(process.cwd(), "src", "app", "globals.css"),
      "utf8",
    );
    expect(globalsCss).toContain('@import "tailwindcss" source("../");');
    expect(globalsCss).toContain("white-space: nowrap;");
    expect(globalsCss).toContain("--canvas: #eaedf3;");
    expect(globalsCss).toContain("--canvas-soft: #dfe4ec;");
    expect(globalsCss).toContain("--surface: #ffffff;");

    const iconSvg = readFileSync(
      join(process.cwd(), "src", "app", "icon.svg"),
      "utf8",
    );
    expect(iconSvg).toContain("#0033CC");
    expect(iconSvg).toContain("#FF9900");

    const loadingTsx = readFileSync(
      join(process.cwd(), "src", "app", "loading.tsx"),
      "utf8",
    );
    expect(loadingTsx).toContain("ShellRouteSkeleton");

    const workspaceLayout = readFileSync(
      join(process.cwd(), "src", "app", "(workspace)", "layout.tsx"),
      "utf8",
    );
    expect(workspaceLayout).toContain("AppShell");

    const staffPage = readFileSync(
      join(process.cwd(), "src", "app", "(workspace)", "staff", "page.tsx"),
      "utf8",
    );
    expect(staffPage).toContain("StaffManagementView");

    const appShellSource = readFileSync(
      join(process.cwd(), "src", "components", "AppShell.tsx"),
      "utf8",
    );
    expect(appShellSource).toContain("md:overflow-hidden");
    expect(appShellSource).toContain("md:overflow-y-auto");

    const pageSkeletonSource = readFileSync(
      join(process.cwd(), "src", "components", "ui", "PageSkeleton.tsx"),
      "utf8",
    );
    for (const variant of [
      "overview",
      "directory",
      "checkin",
      "campaigns",
      "automations",
      "email",
      "sync",
      "staff",
    ]) {
      expect(pageSkeletonSource).toContain(`"${variant}"`);
    }

    const componentFiles = collectUiFiles(join(process.cwd(), "src", "components"));
    for (const file of componentFiles) {
      const source = readFileSync(file, "utf8");
      const badgeLines = source
        .split(/\r?\n/)
        .filter(
          (line) =>
            line.includes("rounded-full") &&
            line.includes("px-") &&
            !line.includes("best-skeleton") &&
            !line.includes("h-6 w-11"),
        );
      for (const badgeLine of badgeLines) {
        expect(
          badgeLine,
          `${file} pill badge must include whitespace-nowrap`,
        ).toContain("whitespace-nowrap");
      }
    }
  });
});
