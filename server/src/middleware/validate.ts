import type { RequestHandler } from "express";
import type { ZodError, ZodType } from "zod";
import { AppError, type ErrorDetail } from "../errors";

type Source = "body" | "query" | "params";

function joinPath(path: PropertyKey[]): string {
  return path.map(String).join(".");
}

function toDetails(error: ZodError): ErrorDetail[] {
  return error.issues.flatMap((issue) => {
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => ({ path: joinPath([...issue.path, key]), message: "Unrecognized field" }));
    }
    return [{ path: joinPath(issue.path), message: issue.message }];
  });
}

/**
 * Validates one part of the request. The parsed body replaces `req.body`.
 * Query and params are read-only in Express 5, so their parsed values go to
 * `res.locals.query` and `res.locals.params`.
 */
export function validate(schema: ZodType, source: Source = "body"): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(new AppError("VALIDATION_ERROR", "Invalid input", toDetails(result.error)));
    }
    if (source === "body") req.body = result.data;
    else res.locals[source] = result.data;
    next();
  };
}
