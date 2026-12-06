import { inviteStaffSchema } from "../../schemas/staff.schema";
import type { ValidatedInput } from "../../core/http/endpoint-input";
import { z } from 'zod';

export const staffInputs = {
  getMe: {},
  postInvite: { body: inviteStaffSchema },
  get: {},
  setActive: { body: z.object({active:z.boolean()}).strict() },
  deleteByStaffId: {},
  postPresence: {},
  postByStaffIdResendActivation: {},
} as const;

export type StaffInput<K extends keyof typeof staffInputs> = ValidatedInput<(typeof staffInputs)[K]>;
