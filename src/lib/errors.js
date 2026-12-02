export class AppError extends Error {
  constructor(code, message, { status = 400, cause, details } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const ErrorCodes = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION: "VALIDATION",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  UPLOAD_POLICY: "UPLOAD_POLICY",
  UPLOAD_FAILED: "UPLOAD_FAILED",
  PROCESSING_FAILED: "PROCESSING_FAILED",
  STORAGE_FAILED: "STORAGE_FAILED",
  DOWNLOAD_FORBIDDEN: "DOWNLOAD_FORBIDDEN",
  ADMIN_ACCESS_DISABLED: "ADMIN_ACCESS_DISABLED",
  INTERNAL: "INTERNAL",
};

export function assert(condition, code, message, options) {
  if (!condition) throw new AppError(code, message, options);
}

const PUBLIC_MESSAGE = {
  UNAUTHENTICATED: "Please sign in to continue.",
  FORBIDDEN: "You do not have permission to do that.",
  NOT_FOUND: "Not found.",
  DOWNLOAD_FORBIDDEN: "You are not authorized to download this file.",
};

/** Convert any thrown value into a safe API payload (never leaks stack traces). */
export function toErrorResponse(error) {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: PUBLIC_MESSAGE[error.code] ?? error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
    };
  }

  // Zod errors can surface raw when a route calls .parse() directly. Treat
  // them as client errors (400) with field paths, not as a 500 — otherwise a
  // bad payload looks like a server crash and the admin form can't show
  // per-field messages.
  if (error && (error.name === "ZodError" || Array.isArray(error?.issues))) {
    const issues = error.issues ?? [];
    return {
      status: 400,
      body: {
        error: {
          code: ErrorCodes.VALIDATION,
          message: PUBLIC_MESSAGE[ErrorCodes.VALIDATION] ?? "Invalid input.",
          details: issues.map((i) => ({
            path: Array.isArray(i.path) ? i.path.join(".") : String(i.path ?? ""),
            message: i.message,
          })),
        },
      },
    };
  }

  // Anything below is genuinely unexpected — log with a correlation id and
  // return a generic body so internals never leak.
  console.error("[unhandled]", error);
  return {
    status: 500,
    body: { error: { code: ErrorCodes.INTERNAL, message: "Something went wrong." } },
  };
}
