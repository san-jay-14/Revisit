import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError } from "../errors";

function isMalformedJson(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  );
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isMalformedJson(error)) return new AppError("VALIDATION_ERROR", "Malformed JSON");

  console.error(error);
  return new AppError("INTERNAL_ERROR", "Something went wrong");
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError("NOT_FOUND", "Route not found"));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const appError = toAppError(error);
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details && { details: appError.details }),
    },
  });
};
