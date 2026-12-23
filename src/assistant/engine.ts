import { z } from "zod";
import { assistantInput, assistantOutput, alternativesOutput, clarificationOutput, compatibilityOutput,
  discoveryOutput, estimateOutput, identificationOutput, intentOutput, offersOutput } from "./contracts.ts";
import type { AssistantInput, AssistantResult, Task } from "./contracts.ts";
import { compareOffers, discoverCatalogue, estimateRepair, explainCompatibility, findAlternatives, identifyDevice,
  nextActions, nextClarification, understandRepair } from "./services.ts";
import type { AssistantSession } from "./services.ts";

const greetingWords = new Set(["hey", "hi", "hello", "howdy", "greetings", "hiya"]);
function isGreeting(text: string): boolean {
  const trimmed = text.trim().toLowerCase().replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length > 48) return false;
  const tokens = trimmed.split(" ");
  if (tokens.length > 4) return false;
  return tokens.some(token => greetingWords.has(token.replace(/[,!.?]*$/, "")));
}

function localTimeOfDay(now: Date): "morning" | "afternoon" | "evening" {
  const hour = now.getHours();
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

const guidanceSchema = z.object({ emphasis: z.enum(["verify-id", "check-fit", "check-cost", "review-evidence"]) }).strict();
type Emphasis = z.infer<typeof guidanceSchema>["emphasis"];
// Callers supply a separately approved adapter. It sees only enums and numeric result counts.
// It has no tools, account context, raw messages, evidence text, or authority over the result.
export type GuidanceAdapter = {
  kind: "live" | "controlled-test";
  guide(input: Readonly<{ task: Task; choices: readonly Emphasis[]; resultCount: number }>, signal: AbortSignal): Promise<unknown>;
};

const headings: Record<Task, string> = {
  understand: "Repair request", identify: "Identify the device", catalogue: "Find a replacement", compatibility: "Check the fit",
  alternatives: "Replacement options", clarify: "Clarify the configuration", offers: "Compare supplier offers", estimate: "Estimate the repair",
};
const guidance: Record<Emphasis, string> = {
  "verify-id": "Check the model or part number against the printed label before acting.",
  "check-fit": "Answer the configuration question using a label, physical check, or service document.",
  "check-cost": "Review the quantity and entered costs before sharing this estimate.",
  "review-evidence": "Open the evidence references to see which configuration they cover.",
};

type Work<Input, Output> = (input: Input, scope: AssistantSession) => Output | Promise<Output>;

function defineRead<I extends z.ZodType, O extends z.ZodType>(input: I, output: O, work: Work<z.output<I>, z.input<O>>) {
  return {
    input,
    output,
    async run(request: z.input<I>, scope: AssistantSession): Promise<z.output<O>> {
      scope.signal.throwIfAborted();
      const result = await work(input.parse(request), scope);
      scope.signal.throwIfAborted();
      return output.parse(result);
    },
  };
}

export function createAssistantEngine({ adapter }: { adapter?: GuidanceAdapter } = {}) {
  const lookup = assistantInput.pick({ message: true, ranking: true, task: true, modelId: true, partId: true,
    privatePartId: true, requestId: true, estimate: true });
  const selected = assistantInput.pick({ message: true, modelId: true, partId: true, privatePartId: true, configuration: true, ranking: true });
  const tools = {
    understand: defineRead(lookup, intentOutput, understandRepair),
    identify: defineRead(assistantInput.pick({ message: true, ranking: true }), identificationOutput, identifyDevice),
    catalogue: defineRead(assistantInput.pick({ message: true, modelId: true, ranking: true }), discoveryOutput, discoverCatalogue),
    compatibility: defineRead(selected, compatibilityOutput, explainCompatibility),
    alternatives: defineRead(selected, alternativesOutput, findAlternatives),
    clarify: defineRead(selected, clarificationOutput, nextClarification),
    offers: defineRead(assistantInput.pick({ message: true, requestId: true, ranking: true }), offersOutput, compareOffers),
    estimate: defineRead(assistantInput.pick({ message: true, requestId: true, estimate: true }), estimateOutput.nullable(), estimateRepair),
  };

  function selectPart(input: AssistantInput) {
    const { message, modelId, partId, privatePartId, configuration, ranking } = input;
    return { message, modelId, partId, privatePartId, configuration, ranking };
  }

  async function guide(request: z.input<typeof assistantInput>, scope: AssistantSession = { signal: AbortSignal.timeout(6500) }) {
    const input = assistantInput.parse(request);
    const scopeInput = { ...input, privatePartId: scope.account ? input.privatePartId : undefined, requestId: scope.account ? input.requestId : undefined };
    const { message, modelId, ranking, partId, privatePartId, requestId, estimate } = scopeInput;
    const intent = await tools.understand.run({ message, modelId, ranking, partId, privatePartId, requestId, estimate }, scope);
    const task = input.task ?? intent.task;
    const usedTools: Task[] = ["understand"];
    const result: AssistantResult = { mode: "local", label: headings[task], task, usedTools, intent,
      summary: "Add the model from the device label or a replacement identifier to begin.", actions: nextActions(scopeInput, scope) };
    if (task !== "understand") usedTools.push(task);

    // If the message is a greeting with no explicit task and no device context,
    // return a natural personalized greeting instead of the structured task flow.
    if (!input.task && isGreeting(message) && !modelId && !partId && !privatePartId) {
      const userName = scope.account?.name || "Friend";
      const timeOfDay = localTimeOfDay(new Date());
      const timeGreeting = timeOfDay === "morning" ? "Good morning" : timeOfDay === "afternoon" ? "Good afternoon" : "Good evening";
      const roleGreeting = scope.account?.role === "technician"
        ? "I can help with device identification and repair compatibility."
        : scope.account?.role === "supplier"
          ? "I can help with product sourcing and inventory questions."
          : "I can help with device identification and sourcing.";
      result.summary = `${timeGreeting}, ${userName}! ${roleGreeting} What are you working on today?`;
      result.mode = "local";
      result.task = "understand";
      result.usedTools = ["understand"];
      result.label = headings["understand"];
      result.actions = nextActions(scopeInput, scope);
      return assistantOutput.parse(result);
    }

    switch (task) {
      case "understand":
        if (intent.category) result.summary = `The description suggests a ${intent.category} issue. Confirm the device and inspect the component before buying a replacement.`;
        break;
      case "identify":
        result.identification = await tools.identify.run({ message, ranking }, scope);
        if (result.identification.models.length || result.identification.parts.length) result.summary = "Confirm the printed identifier before checking a replacement.";
        else if (intent.category) result.summary = `This may be a ${intent.category} issue. Add the model from the device label to narrow the search.`;
        break;
      case "catalogue":
        result.discovery = await tools.catalogue.run({ message, modelId, ranking }, scope);
        result.summary = result.discovery.rows.length ? "Choose a candidate to verify against the device and reviewed evidence." : "No matching catalogue listing was found. Try the exact model or part number.";
        break;
      case "compatibility":
        result.compatibility = await tools.compatibility.run(selectPart(scopeInput), scope);
        usedTools.push("clarify");
        result.clarification = await tools.clarify.run(selectPart(scopeInput), scope);
        result.summary = result.compatibility.explanation;
        if (result.compatibility.verdict === "documented-compatible" && !privatePartId) {
          result.actions = nextActions(scopeInput, scope, true);
        }
        break;
      case "alternatives":
        result.alternatives = await tools.alternatives.run(selectPart(scopeInput), scope);
        result.summary = result.alternatives.rows.length ? "These alternatives have applicable reviewed evidence. Check the requirements for each part." :
          "No evidence-backed alternative was found for this selection.";
        break;
      case "clarify":
        result.clarification = await tools.clarify.run(selectPart(scopeInput), scope);
        result.summary = result.clarification.question?.reason ?? "There is no further reviewed configuration question for this selection. Check the model and part number.";
        break;
      case "offers":
        result.offers = await tools.offers.run({ message, requestId, ranking }, scope);
        result.summary = result.offers.access === "guest" ? "Sign in to compare supplier replies for requests you can access." :
          result.offers.access === "unavailable" ? "This request is unavailable to your account." :
            result.offers.request ? "Offer order reflects reviewed fit, specification coverage, reported availability and costs." : "Choose an authorized sourcing request to compare replies.";
        if (result.offers.request) result.actions.unshift({ kind: "sourcing", label: "Review this request in PartRadar",
          href: "/account/sourcing?request=" + result.offers.request, confirmation: false });
        break;
      case "estimate": {
        const computed = await tools.estimate.run({ message, requestId, estimate }, scope);
        if (computed) result.estimate = computed;
        result.summary = computed ? "This is a provisional estimate based on the displayed inputs." : "Enter costs or select a current accepted offer to calculate an estimate.";
        break;
      }
    }
    if (privatePartId && result.compatibility?.part) result.actions.unshift({ kind: "private-part", label: "Review this private part in PartGraph",
      href: "/account/catalogue/" + encodeURIComponent(privatePartId), confirmation: false });
    result.actions = result.actions.slice(0, 5);
    if (!adapter || (adapter.kind === "live" && (!scope.account || privatePartId || requestId || ["catalogue", "offers", "estimate"].includes(task)))) {
      return assistantOutput.parse(result);
    }
    const choices: Emphasis[] = ["verify-id"];
    if (result.compatibility?.evidence.length || result.alternatives?.rows.some(row => row.evidence.length)) choices.push("review-evidence");
    if (result.clarification?.question) choices.push("check-fit");
    if (result.estimate) choices.push("check-cost");
    const timeout = AbortSignal.any([scope.signal, AbortSignal.timeout(1200)]);
    const outcome = await boundedGuidance(adapter, { task, choices, resultCount: result.discovery?.rows.length ?? result.identification?.models.length ?? 0 }, timeout);
    if (outcome.success && choices.includes(outcome.data.emphasis) && adapter.kind === "live") {
      result.mode = "model-guidance";
      result.guidance = guidance[outcome.data.emphasis];
    }
    return assistantOutput.parse(result);
  }

  return { guide, tools };
}

async function boundedGuidance(adapter: GuidanceAdapter, input: Parameters<GuidanceAdapter["guide"]>[0], signal: AbortSignal) {
  if (signal.aborted) return guidanceSchema.safeParse(null);
  let finish: () => void = () => {};
  const deadline = new Promise<null>(resolve => { finish = () => resolve(null); signal.addEventListener("abort", finish, { once: true }); });
  try {
    const result = await Promise.race([adapter.guide(input, signal), deadline]);
    return guidanceSchema.safeParse(signal.aborted ? null : result);
  }
  catch { return guidanceSchema.safeParse(null); }
  finally { signal.removeEventListener("abort", finish); }
}
