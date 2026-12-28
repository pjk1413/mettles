import { z } from "zod";

// Every API route parses its input through these. Never read request.json() or searchParams directly.
export class BadRequest extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

export function parseQuery<T extends z.ZodType>(url: string | URL, schema: T): z.infer<T> {
  const params = Object.fromEntries(new URL(url).searchParams);
  return check(schema, params);
}

export async function parseJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new BadRequest("bad_json", "The request body is not valid JSON.");
  }
  return check(schema, body);
}

function check<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join(".") || "input";
    throw new BadRequest("bad_input", `Check ${where}.`);
  }
  return parsed.data;
}

/** The error shape every API route returns: { error: { code, message } }. */
export function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}
