import { NextResponse } from "next/server";
import { toErrorResponse } from "./errors";

export function ok(data, init) {
  return NextResponse.json(data, init);
}

export function created(data) {
  return NextResponse.json(data, { status: 201 });
}

export function noContent() {
  return new NextResponse(null, { status: 204 });
}

/**
 * Wrap a route handler with uniform error handling.
 * Handlers stay thin; all business logic lives in src/modules/**.
 */
export function route(handler) {
  return async function wrapped(request, context) {
    try {
      return await handler(request, context);
    } catch (error) {
      const { status, body } = toErrorResponse(error);
      return NextResponse.json(body, { status });
    }
  };
}

export function clientIp(request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null
  );
}

export const headersPrivate = {
  "Cache-Control": "private, no-store, max-age=0",
};
