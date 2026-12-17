import { z } from "zod";

/** The pack dialog's choices — Rule 9.12. Shape only; the server decides the rest. */

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "a date is YYYY-MM-DD");

export const packChoicesSchema = z.strictObject({
  siteKey: z.string().min(1).nullable(),
  startOn: DATE,
  endOn: DATE,
  preparedForMembershipId: z.string().min(1).nullable(),
});

export type PackChoicesInput = z.infer<typeof packChoicesSchema>;
