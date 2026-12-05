import {
  cronJobs,
  makeFunctionReference,
  type FunctionReference,
} from "convex/server";

const processDueAutomationsRef = makeFunctionReference<
  "action",
  Record<string, never>,
  { processedCount: number; sentCount: number; failedCount: number }
>("automations:processDueAutomations") as unknown as FunctionReference<
  "action",
  "internal",
  Record<string, never>,
  { processedCount: number; sentCount: number; failedCount: number }
>;

const crons = cronJobs();

crons.interval(
  "process-due-automations",
  { minutes: 1 },
  processDueAutomationsRef,
  {},
);

export default crons;
