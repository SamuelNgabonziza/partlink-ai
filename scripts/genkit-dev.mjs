import { createAssistantEngine } from "../src/assistant/engine.ts";

if (process.env.GENKIT_ENV !== "dev") throw new Error("Start the local runtime with npm run genkit:dev.");

process.env.GENKIT_REFLECTION_HOST = "127.0.0.1";
process.env.GENKIT_REFLECTION_PORT = "4110";
process.env.GENKIT_REFLECTION_ENABLED = "true";
process.env.ENABLE_FIREBASE_MONITORING = "false";

// This standalone runner registers deterministic guest flows. It never loads Next.js,
// .env.local, Supabase account capabilities, or a model provider.
createAssistantEngine({ developer: true });
console.log("PartLink Genkit Developer UI uses synthetic fixtures and local guidance.");
