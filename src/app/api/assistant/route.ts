import "server-only";

import { appRoute } from "@genkit-ai/next";
import { NextRequest } from "next/server";
import { assistantInput, assistantOutput } from "../../../assistant/contracts";
import { clientKey, containsSensitiveText, EndpointError, expectedOrigin, makeAssistantLimiter, readAssistantBody, within } from "../../../assistant/endpoint";
import { createAssistantEngine } from "../../../assistant/engine";
import { verifyAssistantAccount } from "../../../assistant/server-access";
import { uuid } from "../../../sync/contracts";

export const runtime = "nodejs";
const engine = createAssistantEngine();
const guide = appRoute(engine.guide);
const limited = makeAssistantLimiter();
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, X-PartLink-Account", "X-Content-Type-Options": "nosniff" };
function reply(payload: unknown, status = 200, retry?: number) {
  return Response.json(payload, { status, headers: { ...headers, ...(retry ? { "Retry-After": String(retry) } : {}) } });
}

export async function POST(request: Request) {
  const origin = expectedOrigin();
  if (!origin || request.headers.get("origin") !== origin || request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    return reply({ error: "Open the PartLink assistant to send a repair question." }, 403);
  }
  const accountId = request.headers.get("x-partlink-account");
  if (accountId !== null && !uuid(accountId)) return reply({ error: "Your account session has changed. Reopen the assistant." }, 401);
  const retry = limited(clientKey(request) + (accountId ? ":account" : ":guest"), accountId ? 100 : 24);
  if (retry) return reply({ error: "Too many requests. Wait a moment or use the repair workspace." }, 429, retry);
  const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(6500)]);
  try {
    const incoming = assistantInput.safeParse(await readAssistantBody(request, deadline));
    if (!incoming.success || [incoming.data.message, ...Object.values(incoming.data.configuration ?? {})].some(containsSensitiveText)) {
      return reply({ error: "Check the repair fields. Leave out email addresses, serial numbers, and credentials." }, 422);
    }
    const account = accountId ? await within(verifyAssistantAccount(accountId, deadline), deadline) : null;
    if (accountId && !account) return reply({ error: "Your account session has changed. Reopen the assistant." }, 401);
    const accountWait = accountId && limited("account:" + accountId, 30);
    if (accountWait) return reply({ error: "Too many account requests. Wait a moment before trying again." }, 429, accountWait);
    const data = account ? incoming.data : { ...incoming.data, privatePartId: undefined, requestId: undefined };
    // Do not forward browser headers, account secrets, or streaming requests to the Genkit adapter.
    const payload = new NextRequest(request.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data }) });
    const result = await within(engine.withSession({ signal: deadline, ...(account ? { account } : {}) }, () => guide(payload)), deadline);
    if (!result.ok) return reply({ error: "PartLink couldn’t complete this step. Review the fields or use the repair workspace." }, result.status >= 500 ? 502 : 422);
    const validated = assistantOutput.safeParse((await within(result.json(), deadline) as { result?: unknown }).result);
    if (!validated.success) return reply({ error: "The assistant could not verify its response. Use the repair workspace." }, 502);
    return reply({ result: validated.data });
  } catch (error) {
    if (error instanceof EndpointError) return reply({ error: error.message }, error.status);
    return reply({ error: "The assistant is temporarily unavailable. You can continue in the repair workspace." }, 503);
  }
}
