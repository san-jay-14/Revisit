import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../errors";

export function validate(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      }));
      return next(new AppError("VALIDATION_ERROR", "Invalid input", details));
    }
    req.body = result.data;
    next();
  };
}
