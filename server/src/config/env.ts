import { z } from "zod";

const PLACEHOLDER_SECRET = "change-me";
const MIN_PRODUCTION_SECRET_LENGTH = 16;

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(5000),
    MONGODB_URI: z.string({ error: "is required" }).min(1, "is required"),
    JWT_SECRET: z.string({ error: "is required" }).min(1, "is required"),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && isWeakSecret(env.JWT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: `must not be "${PLACEHOLDER_SECRET}" or shorter than ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
      });
    }
  });

export type Config = z.infer<typeof envSchema>;

function isWeakSecret(secret: string): boolean {
  return secret === PLACEHOLDER_SECRET || secret.length < MIN_PRODUCTION_SECRET_LENGTH;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join("; ")}`);
}
