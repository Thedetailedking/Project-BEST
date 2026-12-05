import {
  anyApi,
  type ApiFromModules,
  type FilterApi,
  type FunctionReference,
} from "convex/server";
import type * as participantsModule from "../../../convex/participants.js";
import type * as syncModule from "../../../convex/sync.js";

export type ParticipantsDomainApi = FilterApi<
  ApiFromModules<{
    participants: typeof participantsModule;
    sync: typeof syncModule;
  }>,
  FunctionReference<"mutation" | "query" | "action", "public">
>;

// Typed wrapper around Convex's dynamic anyApi proxy for Phase 3 registration & sync views.
export const participantsApi = anyApi as unknown as ParticipantsDomainApi;
