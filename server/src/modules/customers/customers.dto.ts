import { collectionPaginationSchema } from "../../schemas/pagination.schema";
import type { ValidatedInput } from "../../core/http/endpoint-input";
import { customerStatusSchema } from "../../schemas/endpoint-bodies.schema";
import { z } from "zod";

export const customersInputs = {
  get: { query: collectionPaginationSchema },
  patchByIdStatus: { body: customerStatusSchema },
  postByIdLinkAccount: { body: z.object({ email: z.string().trim().toLowerCase().email().max(254) }) },
} as const;

export type CustomersInput<K extends keyof typeof customersInputs> = ValidatedInput<(typeof customersInputs)[K]>;
