import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

function wasmModulePlugin() {
  return {
    name: "vitest-wasm-module-loader",
    enforce: "pre" as const,
    load(id: string) {
      if (!id.endsWith(".wasm")) {
        return null;
      }
      const bytesBase64 = readFileSync(id).toString("base64");
      return `const bytes = Uint8Array.from(atob(${JSON.stringify(bytesBase64)}), (c) => c.charCodeAt(0));
export default new WebAssembly.Module(bytes);`;
    },
  };
}

export default defineConfig({
  plugins: [wasmModulePlugin()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    server: {
      deps: {
        inline: ["password-hash-wasm", "@convex-dev/auth"],
      },
    },
    coverage: {
      provider: "v8",
      include: [
        "src/features/sync/**/*.ts",
        "src/features/auth/**/*.ts",
        "src/features/participants/**/*.ts",
        "src/features/email/**/*.ts",
        "src/features/campaigns/**/*.ts",
        "src/features/automations/**/*.ts",
        "src/features/checkin/**/*.ts",
        "src/app/api/sync/**/*.ts",
        "src/app/api/email/**/*.ts",
        "src/app/api/checkin/**/*.ts",
        "src/proxy.ts",
        "convex/sync.ts",
        "convex/auth.ts",
        "convex/users.ts",
        "convex/participants.ts",
        "convex/email.ts",
        "convex/emailMutations.ts",
        "convex/campaigns.ts",
        "convex/campaignsMutations.ts",
        "convex/automations.ts",
        "convex/automationsMutations.ts",
        "convex/crons.ts",
        "convex/checkin.ts",
        "convex/checkinActions.ts",
      ],
    },
  },
});
