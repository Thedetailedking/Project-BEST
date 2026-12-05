import { convexTest } from "convex-test";
import schema from "../../convex/schema.js";
import * as syncModule from "../../convex/sync.js";

// Include `_generated/api.ts` key so `convex-test`'s `findModulesRoot` resolves `./sync` before `npx convex dev` runs.
const convexModules = {
  "./_generated/api.ts": async () => ({}),
  "./sync.ts": async () => syncModule,
};

export function createTestConvex() {
  return convexTest(schema, convexModules);
}
