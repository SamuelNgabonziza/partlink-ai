import "server-only";

import { guideConversation } from "../../../assistant/conversation";
import { assistantInput, assistantOutput } from "../../../assistant/contracts";
import { clientKey, containsSensitiveText, EndpointError, expectedOrigin, makeAssistantLimiter, readAssistantBody, within } from "../../../assistant/endpoint";
import { isFitEvidenceFollowUp } from "../../../assistant/evidence-follow-up";
import { createAssistantEngine } from "../../../assistant/engine";
import { configuredGuidanceAdapter } from "../../../assistant/gemini";
import { configuredMarketplaceModel } from "../../../assistant/gemini-marketplace";
import { hostedMarketplaceQuota } from "../../../assistant/preview-quota";
import { guideMarketplace, publicSearchText } from "../../../assistant/marketplace-guide";
import { isMarketplaceQuestion } from "../../../assistant/marketplace-service";
import { findMarketplaceOffers } from "../../../database/marketplace";
import { verifyAssistantAccount } from "../../../assistant/server-access";
import { assistantLoopbackFixtureOrigin, assistantTrainingFixturesEnabled } from "../../../assistant/training";
import { authConfig } from "../../../auth/config";
import { readReviewedContext } from "../../../database/reverse-sourcing";
import { uuid } from "../../../sync/contracts";

export const runtime = "nodejs";
const adapter = configuredGuidanceAdapter({
  PARTLINK_ASSISTANT_PROVIDER: process.env.PARTLINK_ASSISTANT_PROVIDER,
  get GEMINI_API_KEY() { return process.env.GEMINI_API_KEY; },
});
const engine = createAssistantEngine(adapter ? { adapter } : undefined);
const fixtureOrigin = process.env.PARTLINK_LOCAL_MARKETPLACE_MODEL === "1" ? assistantLoopbackFixtureOrigin() : undefined;
const localMarketplace = !process.env.VERCEL_ENV && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(authConfig()?.origin ?? "https://partlink.invalid").hostname);
const hostedQuota = hostedMarketplaceQuota();
const marketplaceModel = fixtureOrigin
  ? configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: "free-approved", GEMINI_API_KEY: "controlled-fixture" },
    (_url, init) => fetch(fixtureOrigin + "/partlink-test/marketplace-model", init), "controlled")
  : (localMarketplace || hostedQuota) ? configuredMarketplaceModel({ PARTLINK_MARKETPLACE_GEMINI: process.env.PARTLINK_MARKETPLACE_GEMINI,
    PARTLINK_MARKETPLACE_GEMINI_MODEL: process.env.PARTLINK_MARKETPLACE_GEMINI_MODEL,
    PARTLINK_MARKETPLACE_GEMINI_SECONDARY: process.env.PARTLINK_MARKETPLACE_GEMINI_SECONDARY,
    PARTLINK_MARKETPLACE_GEMINI_DAILY_LIMIT: process.env.PARTLINK_MARKETPLACE_GEMINI_DAILY_LIMIT,
    PARTLINK_MARKETPLACE_GEMINI_MINUTE_LIMIT: process.env.PARTLINK_MARKETPLACE_GEMINI_MINUTE_LIMIT,
    get GEMINI_API_KEY() { return process.env.GEMINI_API_KEY; } }, fetch, "live",
  (hostedQuota || localMarketplace && process.env.PARTLINK_LOCAL_GEMINI_EVIDENCE === "1")
    ? event => console.info("PartLink Gemini evaluation", JSON.stringify(event)) : undefined, hostedQuota) : undefined;
const limited = makeAssistantLimiter();
const externalLimit = makeAssistantLimiter();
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
    if (!incoming.success || [incoming.data.message, ...Object.values(incoming.data.configuration ?? {}), ...Object.values(incoming.data.marketplaceContext ?? {})].some(value => typeof value === "string" && containsSensitiveText(value))) {
      return reply({ error: "Check the repair fields. Leave out email addresses, serial numbers, and credentials." }, 422);
    }
    const account = accountId ? await within(verifyAssistantAccount(accountId, deadline), deadline) : null;
    if (accountId && !account) return reply({ error: "Your account session has changed. Reopen the assistant." }, 401);
    const accountWait = accountId && limited("account:" + accountId, 30);
    if (accountWait) return reply({ error: "Too many account requests. Wait a moment before trying again." }, 429, accountWait);
    const role = account?.canManageInventory || account?.accountType === "supplier"
      ? "supplier"
      : account?.canCreateRequest || account?.accountType === "technician"
        ? "technician"
        : account ? "consumer" : "guest";
    const data = account ? incoming.data : { ...incoming.data, privatePartId: undefined, requestId: undefined };
    const config = authConfig();
    const training = assistantTrainingFixturesEnabled();
    let reviewed: ReturnType<typeof readReviewedContext> | undefined;
    const marketplace = !data.task && !data.estimate && !data.requestId && !data.privatePartId && !isFitEvidenceFollowUp(data) && isMarketplaceQuestion(data.message, data.marketplaceContext);
    const guidance = !marketplace && !data.privatePartId && !data.requestId && !data.modelId && !data.partId &&
      !isFitEvidenceFollowUp(data) ? guideConversation(data, Boolean(account), role === "supplier" || role === "technician" ? role : undefined) : undefined;
    const canConverseWithGemini = !data.privatePartId && !data.requestId && !data.estimate &&
      !isFitEvidenceFollowUp(data) && publicSearchText(data.message) &&
      !/\b(?:my|our|current|this)\s+(?:order|quotation|quote|listing|profile|invoice|delivery|request)\b/i.test(data.message);
    const eligible = marketplace || canConverseWithGemini;
    const external = eligible && !externalLimit(accountId ?? clientKey(request), 12) ? marketplaceModel : undefined;
    if (hostedQuota && eligible && !external) {
      console.info("PartLink Gemini routing", JSON.stringify({ outcome: marketplaceModel ? "request-limit" : "configuration" }));
    }
    const marketplaceDeadline = external ? AbortSignal.any([request.signal, AbortSignal.timeout(16_000)]) : deadline;
    const [result, liveOffers] = await Promise.all([
      within(marketplace ? guideMarketplace(data, findMarketplaceOffers, marketplaceDeadline, external)
        : engine.guide(data, { signal: deadline, ...(account ? { account } : {}), reviewedOnly: !training,
        ...(config && !training ? { reviewed: (signal: AbortSignal) => reviewed ??= readReviewedContext(config.url, { training: false }, signal) } : {}),
      }), marketplace ? marketplaceDeadline : deadline),
      !marketplace && canConverseWithGemini && external?.kind === "live" && external.converse
        ? findMarketplaceOffers({ limit: 6 }, deadline).catch(() => [])
        : Promise.resolve([]),
    ]);
    const offersForGemini = marketplace ? result.marketplace?.offers : liveOffers;
    const rewritten = (canConverseWithGemini || (marketplace && result.marketplace)) && external?.kind === "live" && external.converse
      ? await within(external.converse(data.message, guidance?.summary ?? result.summary, marketplaceDeadline, role, {
          ...(account?.displayName ? { name: account.displayName } : {}),
          ...(role === "supplier" ? { supplierVerified: Boolean(account?.canManageInventory) } : {}),
          ...(data.history?.length ? { history: data.history } : {}),
          ...(offersForGemini?.length ? { offers: offersForGemini } : {}),
        }), marketplaceDeadline).catch(() => null)
      : null;
    const validated = assistantOutput.safeParse(rewritten
      ? { ...result, summary: rewritten.text, mode: "model-guidance", conversationModelId: rewritten.modelId,
          ...(marketplace ? { marketplaceMode: "gemini", marketplaceModelId: result.marketplaceModelId ?? rewritten.modelId } : {}) }
      : result);
    if (!validated.success) return reply({ error: "The assistant could not verify its response. Use the repair workspace." }, 502);
    return reply({ result: validated.data });
  } catch (error) {
    if (error instanceof EndpointError) return reply({ error: error.message }, error.status);
    return reply({ error: "The assistant is temporarily unavailable. You can continue in the repair workspace." }, 503);
  }
}
