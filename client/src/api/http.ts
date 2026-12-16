import type { ErrorDetail } from "./types";

const API_PREFIX = "/api";
const NETWORK_ERROR_MESSAGE = "Could not reach the server";
const UNKNOWN_ERROR_MESSAGE = "Something went wrong";

/** The server's error envelope `{ error: { code, message, details } }` as an Error. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[];

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: ErrorDetail[] };
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toApiError(status: number, body: unknown): ApiError {
  const error = (body as ErrorBody | undefined)?.error;
  return new ApiError(
    status,
    error?.code ?? "INTERNAL_ERROR",
    error?.message ?? UNKNOWN_ERROR_MESSAGE,
    error?.details ?? [],
  );
}

const AUTH_PATH_PREFIX = "/auth/";
let onSessionExpired: (() => void) | null = null;

/** Registers what happens when a non-auth request is answered 401 (the cookie expired mid-session). */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

/** One JSON request to the API. Resolves with the parsed body (undefined for 204) or throws ApiError. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}`, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", NETWORK_ERROR_MESSAGE);
  }

  const data = await readJson(response);
  if (!response.ok) {
    // Auth calls answer 401 for wrong credentials or "not logged in"; their callers handle that themselves.
    if (response.status === 401 && !path.startsWith(AUTH_PATH_PREFIX)) onSessionExpired?.();
    throw toApiError(response.status, data);
  }
  return data as T;
}

/** The first message for each field path in the error's details. */
export function fieldErrors(error: ApiError): Record<string, string> {
  const messages: Record<string, string> = {};
  for (const detail of error.details) {
    if (!(detail.path in messages)) messages[detail.path] = detail.message;
  }
  return messages;
}

export interface FormErrors {
  fields: Record<string, string>;
  /** Shown above the form when no message belongs to one of its fields. */
  form: string | null;
}

/** The form field a detail path belongs to: the path itself, else its first segment ("topics.2" is "topics"). */
function fieldFor(path: string, fieldNames: string[]): string | undefined {
  if (fieldNames.includes(path)) return path;
  const [first] = path.split(".");
  return fieldNames.includes(first) ? first : undefined;
}

/** Splits an error into messages for the given form fields, or one form-level message if none match. */
export function toFormErrors(error: unknown, fieldNames: string[]): FormErrors {
  if (!(error instanceof ApiError)) return { fields: {}, form: UNKNOWN_ERROR_MESSAGE };
  const fields: Record<string, string> = {};
  for (const detail of error.details) {
    const field = fieldFor(detail.path, fieldNames);
    if (field && !(field in fields)) fields[field] = detail.message;
  }
  return { fields, form: Object.keys(fields).length > 0 ? null : error.message };
}
