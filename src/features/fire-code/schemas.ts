import { z } from "zod";

/**
 * The fire-code Server Actions' inputs — Rules 9.6, 9.10. Shape only: what
 * an entry must hold is `validateFireCodeProfileEntry`'s (`src/domain`),
 * checked again in the adapter.
 */

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "a date is YYYY-MM-DD");

export const recordProfileSchema = z.strictObject({
  siteKey: z.string().min(1),
  storageMethod: z.string().min(1),
  permit: z
    .strictObject({
      number: z.string(),
      issuedBy: z.string(),
      issuedOn: z.string(),
      expiresOn: z.union([DATE, z.literal(""), z.null()]),
    })
    .nullable(),
  note: z.string(),
});

export type RecordProfileInput = z.infer<typeof recordProfileSchema>;

export const checkNowSchema = z.strictObject({});
