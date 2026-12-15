import { IANAZone } from "luxon";
import { z } from "zod";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores everything after 72 bytes
const MAX_EMAIL_LENGTH = 254;

const registerEmail = z.string().trim().toLowerCase().max(MAX_EMAIL_LENGTH).pipe(z.email());

const registerPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH)
  .max(MAX_PASSWORD_LENGTH)
  .refine((password) => Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES, {
    message: `Must be at most ${MAX_PASSWORD_BYTES} bytes`,
  });

const timezone = z.string().refine((zone) => IANAZone.isValidZone(zone), {
  message: "Invalid timezone",
});

export const registerSchema = z.object({
  email: registerEmail,
  password: registerPassword,
  timezone: timezone.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
