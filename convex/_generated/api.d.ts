/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as automations from "../automations.js";
import type * as automationsMutations from "../automationsMutations.js";
import type * as campaigns from "../campaigns.js";
import type * as campaignsMutations from "../campaignsMutations.js";
import type * as checkin from "../checkin.js";
import type * as checkinActions from "../checkinActions.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as emailMutations from "../emailMutations.js";
import type * as functions from "../functions.js";
import type * as ops from "../ops.js";
import type * as participants from "../participants.js";
import type * as sync from "../sync.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  automations: typeof automations;
  automationsMutations: typeof automationsMutations;
  campaigns: typeof campaigns;
  campaignsMutations: typeof campaignsMutations;
  checkin: typeof checkin;
  checkinActions: typeof checkinActions;
  crons: typeof crons;
  email: typeof email;
  emailMutations: typeof emailMutations;
  functions: typeof functions;
  ops: typeof ops;
  participants: typeof participants;
  sync: typeof sync;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
};
