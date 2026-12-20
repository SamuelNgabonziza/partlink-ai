import { assistantTrainingFixturesEnabled } from "../../../../assistant/training";
import { serverAuth, verifiedUser } from "../../../../auth/server";
import { isKind, readOperation, recordKey } from "../../../../sync/contracts";
import { SupabaseWorkspaceRepository } from "../../../../sync/repository";

const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie, X-PartLink-Account" };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });

async function session(request: Request) {
  const auth = await serverAuth(true);
  if (!auth) return reply({ error: "unavailable" }, 503);
  const { user, unavailable } = await verifiedUser(auth);
  if (unavailable) return reply({ error: "unavailable" }, 503);
  if (!user || user.is_anonymous || user.id !== request.headers.get("x-partlink-account")) {
    return reply({ error: "session" }, 401);
  }
  return { auth, owner: user.id };
}

export async function GET(request: Request) {
  const current = await session(request);
  if (current instanceof Response) return current;
  const params = new URL(request.url).searchParams;
  if (params.get("session") === "1") return reply({ status: "active" });
  const cursor = params.get("cursor");
  if (cursor) {
    const [kind, id, extra] = cursor.split("/");
    if (!isKind(kind) || !recordKey(id) || extra !== undefined) return reply({ error: "invalid" }, 422);
  }
  try {
    const page = await new SupabaseWorkspaceRepository(current.auth.client, current.owner).list(cursor);
    return reply(assistantTrainingFixturesEnabled() ? page : { ...page, items: page.items.filter(item => item.kind === "preferences") });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}

export async function POST(request: Request) {
  const current = await session(request);
  if (current instanceof Response) return current;
  if (request.headers.get("origin") !== current.auth.origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") return reply({ error: "origin" }, 403);
  let operation;
  try { operation = readOperation(await readBody(request)); }
  catch { return reply({ error: "invalid" }, 422); }
  // The legacy repair and device payloads only recognize the training catalogue.
  if (operation.kind !== "preferences" && !assistantTrainingFixturesEnabled()) return reply({ error: "invalid" }, 422);
  try {
    const result = await new SupabaseWorkspaceRepository(current.auth.client, current.owner).write(operation);
    return reply(result, result.status === "conflict" ? 409 : 200);
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body");
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(body + decoder.decode());
      size += chunk.value.byteLength;
      if (size > 40000) throw new Error("Workspace request too large");
      body += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
