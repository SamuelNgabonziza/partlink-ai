import { z } from "zod";
import type { GuidanceAdapter } from "./engine.ts";
import { makeAssistantLimiter, readBoundedJson } from "./endpoint.ts";

const responseSchema = z.object({
  candidates: z.array(z.object({
    finishReason: z.literal("STOP"),
    content: z.object({ parts: z.array(z.object({ text: z.string().max(256).optional(), thought: z.boolean().optional() })).max(4) }),
  })).length(1),
});
const model = "gemini-3.1-flash-lite";
const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";

type ProviderEnv = Readonly<{
  PARTLINK_ASSISTANT_PROVIDER?: string | undefined;
  GEMINI_API_KEY?: string | undefined;
}>;

// Only the server route supplies its environment. A key alone never enables inference.
export function configuredGuidanceAdapter(env: ProviderEnv, fetcher: typeof fetch = fetch): GuidanceAdapter | undefined {
  if (env.PARTLINK_ASSISTANT_PROVIDER !== "gemini-free-approved") return;
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return;
  const limited = makeAssistantLimiter();
  return {
    kind: "live",
    async guide({ task, choices, resultCount }, signal) {
      if (signal.aborted || limited("gemini", 12)) return null;
      const reply = await fetcher(url, {
        method: "POST", cache: "no-store", redirect: "error", signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{
            text: "Choose one allowed emphasis for this repair step. Choose review-evidence when an existing source is the best next step, check-fit when a configuration detail is needed, or verify-id when the identity needs confirmation. " +
              JSON.stringify({ task, choices, resultCount }),
          }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: { type: "object", properties: { emphasis: { type: "string", enum: choices } }, required: ["emphasis"], additionalProperties: false },
            candidateCount: 1, maxOutputTokens: 64, thinkingConfig: { thinkingLevel: "MINIMAL" },
          },
        }),
      });
      if (!reply.ok) {
        void reply.body?.cancel().catch(() => undefined);
        return null;
      }
      const parsed = responseSchema.safeParse(await readBoundedJson(reply, signal, 8192));
      if (!parsed.success) return null;
      const part = parsed.data.candidates[0]?.content.parts.find(item => !item.thought && item.text);
      return part?.text ? JSON.parse(part.text) as unknown : null;
    },
  };
}
