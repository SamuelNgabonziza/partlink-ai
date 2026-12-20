import { assistantTrainingFixturesEnabled } from "../../../../assistant/training";
import { serverAuth, verifiedUser } from "../../../../auth/server";
import { readImport } from "../../../../catalogue/import-contract";
import { listPrivateParts } from "../../../../database/private-catalogue";
import { uuid } from "../../../../sync/contracts";

const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie, X-PartLink-Account" },
});

async function session(request: Request) {
  const auth = await serverAuth(true);
  if (!auth) return reply({ error: "Account service is unavailable." }, 503);
  const { user, unavailable } = await verifiedUser(auth);
  if (unavailable) return reply({ error: "Account service is unavailable." }, 503);
  if (!user || user.is_anonymous || user.id !== request.headers.get("x-partlink-account")) {
    return reply({ error: "Your account session has changed. Reopen CatalogAI." }, 401);
  }
  return { auth, owner: user.id };
}

export async function GET(request: Request) {
  const current = await session(request);
  if (current instanceof Response) return current;
  const after = new URL(request.url).searchParams.get("after");
  if (after !== null && !uuid(after)) return reply({ error: "Invalid catalogue page." }, 422);
  try { return reply(await listPrivateParts(current.auth.client, current.owner, after)); }
  catch { return reply({ error: "Private catalogue storage is unavailable." }, 503); }
}

async function boundedJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing import.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let value = "";
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 256000) throw new Error("Import request is too large.");
      value += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(value + decoder.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function POST(request: Request) {
  const current = await session(request);
  if (current instanceof Response) return current;
  if (request.headers.get("origin") !== current.auth.origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return reply({ error: "Open CatalogAI within your account before importing." }, 403);
  }
  let reviewed;
  try {
    const input = await boundedJson(request);
    reviewed = readImport(input);
    if (reviewed.rights === "synthetic" && !assistantTrainingFixturesEnabled()) throw new Error("Synthetic import is disabled.");
  } catch {
    return reply({ error: "The import is invalid. Check permissions, confirmed rows and field limits." }, 422);
  }
  // One statement makes every batch atomic. The owner comes from auth.uid() and its column
  // cannot be written by the caller. A unique index also handles concurrent duplicate imports.
  const { error } = await current.auth.client.from("catalogue_imports").insert(reviewed.parts.map(part => ({
    manufacturer: part.manufacturer, model: part.model, part_number: part.partNumber, category: part.category,
    attributes: part.attributes, price: part.price, currency: part.currency, availability: part.availability,
    source_reference: part.sourceReference, source_label: reviewed.source, rights: reviewed.rights, original_row: part.original,
  })), { defaultToNull: false });
  if (error?.code === "23505") return reply({ error: "A matching identity is already in your private catalogue. Review the existing record before trying again." }, 409);
  if (error) return reply({ error: "Private catalogue storage is unavailable. No rows were confirmed." }, 503);
  return reply({ count: reviewed.parts.length }, 201);
}
