import { AsyncLocalStorage } from "node:async_hooks";
import { INVALID_SPAN_CONTEXT, trace } from "@opentelemetry/api";
import { genkit } from "genkit";
import { configureInstrumentation, disableGenkitOTelInitialization, setTelemetryServerUrl } from "genkit/tracing";
import { z } from "zod";
import { assistantInput, assistantOutput, alternativesOutput, clarificationOutput, compatibilityOutput,
  discoveryOutput, estimateOutput, identificationOutput, intentOutput, offersOutput } from "./contracts.ts";
import type { AssistantInput, AssistantResult, Task } from "./contracts.ts";
import { compareOffers, discoverCatalogue, estimateRepair, explainCompatibility, findAlternatives, identifyDevice,
  nextActions, nextClarification, understandRepair } from "./services.ts";
import type { AssistantSession } from "./services.ts";

const guidanceSchema = z.object({ emphasis: z.enum(["verify-id", "check-fit", "check-cost", "review-evidence"]) }).strict();
type Emphasis = z.infer<typeof guidanceSchema>["emphasis"];
type Draft7Schema = NonNullable<Parameters<ReturnType<typeof genkit>["defineTool"]>[0]["inputJsonSchema"]>;
function flowSchema(schema: z.ZodType, io: "input" | "output") {
  // Give Genkit JSON Schema directly. PartLink's refinements run in the patched Zod 4 validators.
  const json = z.toJSONSchema(schema, { target: "draft-7", io });
  delete json.$schema;
  // Zod's return type covers older drafts too, even with an explicit Draft 7 target.
  return json as Draft7Schema;
}

// Callers supply a separately approved adapter. It sees only enums and numeric result counts.
// It has no tools, account context, raw messages, evidence text, or authority over the result.
export type GuidanceAdapter = {
  kind: "live" | "controlled-test";
  guide(input: Readonly<{ task: Task; choices: readonly Emphasis[]; resultCount: number }>, signal: AbortSignal): Promise<unknown>;
};

const descriptions: Record<Task, string> = {
  understand: "Classify the supported repair category and suggest a read-only PartLink stage.",
  identify: "Find possible device models and replacement identifiers with PartVision and optional PartAdapt preferences.",
  catalogue: "Find synthetic parts and any private parts visible to the verified owner.",
  compatibility: "Explain the deterministic PartGraph verdict and independently reviewed citations.",
  alternatives: "Find alternatives that PartGraph has not ruled out with reviewed evidence.",
  clarify: "Choose a useful next configuration question from PartGraph.",
  offers: "Read eligible requests and compare the offers visible to the verified account.",
  estimate: "Calculate a provisional RepairIQ estimate from entered amounts or an accepted, current offer.",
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

export function createAssistantEngine({ developer = false, adapter }: { developer?: boolean; adapter?: GuidanceAdapter } = {}) {
  if (!developer) {
    // Only the separate synthetic development process may start reflection or export Genkit traces.
    process.env.GENKIT_REFLECTION_ENABLED = "false";
    process.env.ENABLE_FIREBASE_MONITORING = "false";
    delete process.env.GENKIT_TELEMETRY_SERVER;
    setTelemetryServerUrl("");
    disableGenkitOTelInitialization();
    // Genkit action spans contain inputs and outputs by default, even with a host-provided tracer.
    const span = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);
    configureInstrumentation({
      runInNewSpan: (_info, next) => next(span, { traceId: "", spanId: "", setMetadata() {} }),
    });
  }
  const ai = genkit({ name: "PartLink AI", promptDir: null, plugins: [] });
  const context = new AsyncLocalStorage<AssistantSession>();
  const session = () => context.getStore() ?? { signal: AbortSignal.timeout(6500) };
  type Work<Input, Output> = (input: Input, scope: AssistantSession) => Output | Promise<Output>;
  const flowSchemas = (input: z.ZodType, output: z.ZodType) => ({
    inputJsonSchema: flowSchema(input, "input"),
    outputJsonSchema: flowSchema(output, "output"),
  });

  function defineRead<I extends z.ZodType, O extends z.ZodType>(task: Task, inputSchema: I, outputSchema: O,
    work: Work<z.infer<I>, z.infer<O>>) {
    const contract = flowSchemas(inputSchema, outputSchema);
    const tool = ai.defineTool({ name: "partlink_" + task, description: descriptions[task], ...contract },
      async input => {
        const scope = session();
        scope.signal.throwIfAborted();
        return outputSchema.parse(await work(inputSchema.parse(input), scope));
      });
    const flow = ai.defineFlow({ name: "partlink-" + task, ...contract }, async input => await tool(input));
    // The registered tool validates its output with outputSchema before returning it.
    return (input: z.input<I>) => flow(input) as Promise<z.output<O>>;
  }

  const lookup = assistantInput.pick({ message: true, ranking: true, task: true, modelId: true, partId: true,
    privatePartId: true, requestId: true, estimate: true });
  const selected = assistantInput.pick({ message: true, modelId: true, partId: true, privatePartId: true, configuration: true, ranking: true });
  const tools = {
    understand: defineRead("understand", lookup, intentOutput, understandRepair),
    identify: defineRead("identify", assistantInput.pick({ message: true, ranking: true }), identificationOutput, identifyDevice),
    catalogue: defineRead("catalogue", assistantInput.pick({ message: true, modelId: true, ranking: true }), discoveryOutput, discoverCatalogue),
    compatibility: defineRead("compatibility", selected, compatibilityOutput, explainCompatibility),
    alternatives: defineRead("alternatives", selected, alternativesOutput, findAlternatives),
    clarify: defineRead("clarify", selected, clarificationOutput, nextClarification),
    offers: defineRead("offers", assistantInput.pick({ message: true, requestId: true, ranking: true }), offersOutput, compareOffers),
    estimate: defineRead("estimate", assistantInput.pick({ message: true, requestId: true, estimate: true }), estimateOutput.nullable(), estimateRepair),
  };

  function selectPart(input: AssistantInput) {
    const { message, modelId, partId, privatePartId, configuration, ranking } = input;
    return { message, modelId, partId, privatePartId, configuration, ranking };
  }

  const guide = ai.defineFlow({ name: "partlink-guide", ...flowSchemas(assistantInput, assistantOutput) }, async request => {
    const input = assistantInput.parse(request);
    const scope = session();
    const scopeInput = { ...input, privatePartId: scope.account ? input.privatePartId : undefined, requestId: scope.account ? input.requestId : undefined };
    const { message, modelId, ranking, partId, privatePartId, requestId, estimate } = scopeInput;
    const intent = await tools.understand({ message, modelId, ranking, partId, privatePartId, requestId, estimate });
    const task = input.task ?? intent.task;
    const usedTools: Task[] = ["understand"];
    const result: AssistantResult = { mode: "local", label: headings[task], task, usedTools, intent,
      summary: "Add the model from the device label or a replacement identifier to begin.", actions: nextActions(scopeInput, scope) };
    if (task !== "understand") usedTools.push(task);
    switch (task) {
      case "understand":
        if (intent.category) result.summary = `The description suggests a ${intent.category} issue. Confirm the device and inspect the component before buying a replacement.`;
        break;
      case "identify":
        result.identification = await tools.identify({ message, ranking });
        if (result.identification.models.length || result.identification.parts.length) result.summary = "Confirm the printed identifier before checking a replacement.";
        else if (intent.category) result.summary = `This may be a ${intent.category} issue. Add the model from the device label to narrow the search.`;
        break;
      case "catalogue":
        result.discovery = await tools.catalogue({ message, modelId, ranking });
        result.summary = result.discovery.rows.length ? "Choose a candidate to verify against the device and reviewed evidence." : "No matching catalogue listing was found. Try the exact model or part number.";
        break;
      case "compatibility":
        result.compatibility = await tools.compatibility(selectPart(scopeInput));
        usedTools.push("clarify");
        result.clarification = await tools.clarify(selectPart(scopeInput));
        result.summary = result.compatibility.explanation;
        if (result.compatibility.verdict === "documented-compatible" && !privatePartId) {
          result.actions = nextActions(scopeInput, scope, true);
        }
        break;
      case "alternatives":
        result.alternatives = await tools.alternatives(selectPart(scopeInput));
        result.summary = result.alternatives.rows.length ? "These alternatives have applicable reviewed evidence. Check the requirements for each part." :
          "No evidence-backed alternative was found for this selection.";
        break;
      case "clarify":
        result.clarification = await tools.clarify(selectPart(scopeInput));
        result.summary = result.clarification.question?.reason ?? "There is no further reviewed configuration question for this selection. Check the model and part number.";
        break;
      case "offers":
        result.offers = await tools.offers({ message, requestId, ranking });
        result.summary = result.offers.access === "guest" ? "Sign in to compare supplier replies for requests you can access." :
          result.offers.access === "unavailable" ? "This request is unavailable to your account." :
            result.offers.request ? "Offer order reflects reviewed fit, specification coverage, reported availability and costs." : "Choose an authorized sourcing request to compare replies.";
        if (result.offers.request) result.actions.unshift({ kind: "sourcing", label: "Review this request in PartRadar",
          href: "/account/sourcing?request=" + result.offers.request, confirmation: false });
        break;
      case "estimate": {
        const computed = await tools.estimate({ message, requestId, estimate });
        if (computed) result.estimate = computed;
        result.summary = computed ? "This is a provisional estimate based on the displayed inputs." : "Enter costs or select a current accepted offer to calculate an estimate.";
        break;
      }
    }
    if (privatePartId && result.compatibility?.part) result.actions.unshift({ kind: "private-part", label: "Review this private part in PartGraph",
      href: "/account/catalogue/" + encodeURIComponent(privatePartId), confirmation: false });
    result.actions = result.actions.slice(0, 5);
    if (!adapter || (adapter.kind === "live" && (!scope.account || privatePartId || requestId || ["catalogue", "offers", "estimate"].includes(task)))) {
      return result;
    }
    const choices: Emphasis[] = ["verify-id"];
    if (result.compatibility?.evidence.length || result.alternatives?.rows.some(row => row.evidence.length)) choices.push("review-evidence");
    if (result.clarification?.question) choices.push("check-fit");
    if (result.estimate) choices.push("check-cost");
    if (adapter.kind === "live" && choices.length < 2) return result;
    const timeout = AbortSignal.any([scope.signal, AbortSignal.timeout(1200)]);
    const outcome = await boundedGuidance(adapter, { task, choices, resultCount: result.discovery?.rows.length ?? result.identification?.models.length ?? 0 }, timeout);
    if (outcome.success && choices.includes(outcome.data.emphasis) && adapter.kind === "live") {
      result.mode = "model-guidance";
      result.guidance = guidance[outcome.data.emphasis];
    }
    return result;
  });

  return { guide, tools, withSession: <T>(access: AssistantSession, run: () => T) => context.run(access, run) };
}

async function boundedGuidance(adapter: GuidanceAdapter, input: Parameters<GuidanceAdapter["guide"]>[0], signal: AbortSignal) {
  if (signal.aborted) return guidanceSchema.safeParse(null);
  let finish: () => void = () => {};
  const deadline = new Promise<null>(resolve => { finish = () => resolve(null); signal.addEventListener("abort", finish, { once: true }); });
  try { return guidanceSchema.safeParse(await Promise.race([adapter.guide(input, signal), deadline])); }
  catch { return guidanceSchema.safeParse(null); }
  finally { signal.removeEventListener("abort", finish); }
}
