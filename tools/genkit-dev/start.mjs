import { genkit } from "genkit";
import { createRequire } from "node:module";
import { createAssistantEngine } from "../../src/assistant/engine.ts";

if (process.env.GENKIT_ENV !== "dev") throw new Error("Start the local runtime with npm run genkit:dev.");

process.env.GENKIT_REFLECTION_HOST = "127.0.0.1";
process.env.GENKIT_REFLECTION_PORT = "4110";
process.env.GENKIT_REFLECTION_ENABLED = "true";
process.env.ENABLE_FIREBASE_MONITORING = "false";

// The app owns these schemas and its patched Zod version.
const { z } = createRequire(new URL("../../package.json", import.meta.url))("zod");

const descriptions = {
  understand: "Classify the supported repair category and suggest a read-only PartLink stage.",
  identify: "Find possible device models and replacement identifiers with PartVision and optional PartAdapt preferences.",
  catalogue: "Find synthetic parts and any private parts visible to the verified owner.",
  compatibility: "Explain the deterministic PartGraph verdict and independently reviewed citations.",
  alternatives: "Find alternatives that PartGraph has not ruled out with reviewed evidence.",
  clarify: "Choose a useful next configuration question from PartGraph.",
  offers: "Read eligible requests and compare the offers visible to the verified account.",
  estimate: "Calculate a provisional RepairIQ estimate from entered amounts or an accepted, current offer.",
};

function draft7(schema, io) {
  const json = z.toJSONSchema(schema, { target: "draft-7", io });
  delete json.$schema;
  return json;
}

function schemas(input, output) {
  return { inputJsonSchema: draft7(input, "input"), outputJsonSchema: draft7(output, "output") };
}

const ai = genkit({ name: "PartLink AI", promptDir: null, plugins: [] });
const engine = createAssistantEngine();

// Reflection never receives account capabilities, a provider, or the Next.js environment loader.
for (const [task, read] of Object.entries(engine.tools)) {
  const contract = schemas(read.input, read.output);
  const tool = ai.defineTool({ name: "partlink_" + task, description: descriptions[task], ...contract },
    input => read.run(input, { signal: AbortSignal.timeout(6500) }));
  ai.defineFlow("partlink-" + task, input => tool(input));
}
ai.defineFlow("partlink-guide", input => engine.guide(input));
console.log("PartLink Genkit Developer UI uses synthetic fixtures and local guidance.");
