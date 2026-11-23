import { z } from "zod";

const Base = z.object({
  DATABASE_URL: z
    .string({ error: "is required" })
    .regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection URL"),
});

const Production = Base.extend({
  AUTH_SECRET: z
    .string({ error: "is required (generate one with: openssl rand -base64 32)" })
    .min(32, "must be at least 32 characters (generate one with: openssl rand -base64 32)"),
});

/** Every configuration problem, as "NAME: what's wrong". Empty when the config is usable. */
export function configProblems(env: Record<string, string | undefined>): string[] {
  const schema = env.NODE_ENV === "production" ? Production : Base;
  const result = schema.safeParse(env);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`);
}
