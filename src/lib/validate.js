import { AppError, ErrorCodes } from "./errors";

/** Parse a payload with a zod schema, surfacing field errors as a 422. */
export function parse(schema, payload) {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new AppError(ErrorCodes.VALIDATION, "Invalid input.", {
      status: 422,
      details: result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    });
  }
  return result.data;
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new AppError(ErrorCodes.VALIDATION, "Request body must be valid JSON.", {
      status: 400,
    });
  }
}
