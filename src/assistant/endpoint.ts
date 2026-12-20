import { isIP } from "node:net";
import { configuredAuthOrigin } from "../auth/founder-preview.mjs";

export const maxAssistantBytes = 12_288;

export class EndpointError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function within<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new EndpointError(504, "The assistant timed out. Try a shorter request or open the repair workspace."));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function readAssistantBody(request: Request, signal: AbortSignal) {
  const parsed = await readBoundedJson(request, signal, maxAssistantBytes);
  if (!boundedFields(parsed)) throw new EndpointError(422, "Use at most 18 configuration details and 24 entries per personalization list.");
  return parsed;
}

export async function readBoundedJson(message: Request | Response, signal: AbortSignal, maxBytes: number) {
  const length = message.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw new EndpointError(413, "The message is too large.");
  const reader = message.body?.getReader();
  if (!reader) throw new EndpointError(400, "Enter a repair question.");
  let text = "";
  let size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const next = await within(reader.read(), signal);
      if (next.done) return JSON.parse(text + decoder.decode()) as unknown;
      size += next.value.byteLength;
      if (size > maxBytes) throw new EndpointError(413, "The message is too large.");
      text += decoder.decode(next.value, { stream: true });
    }
  } catch (error) {
    if (error instanceof EndpointError) throw error;
    throw new EndpointError(400, "Send a valid JSON repair question.");
  } finally { void reader.cancel().catch(() => undefined); }
}

// Bound incoming collection sizes before validating the request schema.
function boundedFields(value: unknown) {
  const record = (input: unknown): Record<string, unknown> | undefined =>
    typeof input === "object" && input !== null && !Array.isArray(input) ? input as Record<string, unknown> : undefined;
  const body = record(value);
  const configuration = record(body?.configuration);
  const ranking = record(body?.ranking);
  const corrections = record(ranking?.corrections);
  return (!configuration || Object.keys(configuration).length <= 18) && (!corrections || Object.keys(corrections).length <= 24) &&
    (!Array.isArray(ranking?.feedback) || ranking.feedback.length <= 24);
}

export function expectedOrigin() {
  const configured = configuredAuthOrigin(process.env);
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.origin;
  } catch { return null; }
}

export function clientKey(request: Request) {
  const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  return forwarded && isIP(forwarded) ? "network:" + forwarded : "network:shared";
}

export function makeAssistantLimiter(windowMs = 60_000, maxKeys = 2_048) {
  const entries = new Map<string, { hits: number; expiry: number }>();
  return (key: string, maximum: number, now = Date.now()): number | null => {
    const entry = entries.get(key);
    if (entry && entry.expiry > now) {
      if (entry.hits >= maximum) return Math.ceil((entry.expiry - now) / 1000);
      entry.hits++;
      return null;
    }
    if (entries.size >= maxKeys && !entry) {
      for (const [existing, value] of entries) if (value.expiry <= now) entries.delete(existing);
      if (entries.size >= maxKeys) return Math.ceil(windowMs / 1000);
    }
    entries.set(key, { hits: 1, expiry: now + windowMs });
    return null;
  };
}

export function containsSensitiveText(message: string) {
  return /(?:-----BEGIN [A-Z ]*PRIVATE KEY|\bsb_secret_[\w-]+|\bBearer\s+[\w.-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\b(?:password|api[ -]?key|token|serial(?: number)?|s\/n)\s*[:=]\s*\S|\b[^\s@]+@[^\s@]+\.[^\s@]+)/i.test(message);
}
