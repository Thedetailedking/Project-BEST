import { z } from "zod";

export const AttendanceStatusSchema = z.enum(["checked_in", "reversed"]);
export type AttendanceStatus = z.infer<typeof AttendanceStatusSchema>;

export const AttendanceMethodSchema = z.enum(["staff_search", "walk_in"]);
export type AttendanceMethod = z.infer<typeof AttendanceMethodSchema>;

export const WritebackStatusSchema = z.enum(["pending", "synced", "failed"]);
export type WritebackStatus = z.infer<typeof WritebackStatusSchema>;

export interface AttendanceStats {
  total_registered: number;
  prior_registered: number;
  checked_in: number;
  not_checked_in: number;
  walk_ins: number;
  attendance_pct: number;
}

const OptionalEmailSchema = z
  .string()
  .trim()
  .max(320)
  .optional()
  .refine(
    (val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    "Enter a valid email address or leave blank.",
  );

export const WalkInInputSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required.").max(140),
  email: OptionalEmailSchema,
  phone: z.string().trim().max(40).optional(),
  team_department: z.string().trim().max(120).optional(),
  referrer: z.string().trim().max(120).optional(),
  confirm_duplicate: z.boolean().optional().default(false),
});

export type WalkInInput = z.input<typeof WalkInInputSchema>;
export type NormalizedWalkInInput = z.output<typeof WalkInInputSchema>;

export const AttendanceCorrectionSchema = z.object({
  participantId: z.string().min(1),
  reason: z.string().trim().min(3, "Enter a reason for reversing check-in.").max(300),
});

export const CheckInWritebackRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("pull_pending"),
    limit: z.number().int().min(1).max(100).optional().default(50),
  }),
  z.object({
    action: z.literal("ack_writeback"),
    results: z
      .array(
        z.object({
          writeback_id: z.string().min(1),
          ok: z.boolean(),
          error: z.string().trim().max(500).optional(),
        }),
      )
      .min(1)
      .max(100),
  }),
]);

export type CheckInWritebackRequest = z.infer<typeof CheckInWritebackRequestSchema>;
