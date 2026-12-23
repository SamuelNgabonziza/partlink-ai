# Repair assistant

Open `/assistant` from the repair dashboard or the signed-in profile menu. Enter a device label, a part number, or a symptom. Confirm a candidate and answer any configuration question using the device label or service documentation. The assistant displays evidence and keeps the latest selections in the open tab. It sends the current question and selected repair details on each request.

## Flows and permissions

| Flow | Existing PartLink service |
| --- | --- |
| `partlink-understand` | Repair-intent classification and bounded tool selection |
| `partlink-identify` | PartVision candidate matching and optional PartAdapt preferences |
| `partlink-catalogue` | Synthetic examples and signed-in, owner-scoped CatalogAI search |
| `partlink-compatibility` | PartGraph verdict, constraints, and reviewed sources |
| `partlink-clarify` | PartGraph ranked configuration question |
| `partlink-alternatives` | Alternatives supported by PartGraph evidence |
| `partlink-offers` | PartRadar read-only request and offer comparison |
| `partlink-estimate` | RepairIQ calculation from entered costs or a current accepted offer |

The guide runs at most three typed read tools per request. PartGraph decides fit, and private listing claims supply no compatibility observations. An authorized technician can open a prefilled synthetic sourcing draft after a documented fit. Native PartRadar and workspace confirmations handle creating, sharing, inviting, accepting and saving. The assistant itself cannot write records.

The API checks the configured `PARTLINK_AUTH_ORIGIN`, verifies private account scope through Supabase, and returns private, no-store responses. Its maximum body is 12,288 bytes, with tight field limits and a 6.5-second request deadline. It applies in-memory minute quotas by account and network. These quotas apply to each server instance. Private catalogue discovery checks up to 200 reviewed records per query. The account's full catalogue remains available in CatalogAI.

## Development and production boundaries

The production route invokes eight read-only tasks and the guide directly through the TypeScript assistant engine. It uses the same Zod schemas for the task inputs, task results and assistant response. The engine receives an explicit, request-scoped account capability from the Next.js endpoint. Routing, tool selection, roles, limits, provider selection and evidence rules are unchanged. The application does not start a Genkit runtime or produce Genkit action spans.

The optional Genkit Developer UI lives in its own dependency package under `tools/genkit-dev`. With Node 24, run:

```sh
npm ci
npm --prefix tools/genkit-dev ci
npm run genkit:dev
```

Open the [local Developer UI](http://127.0.0.1:4000/) and choose `partlink-guide`, or invoke any of the eight individual domain flows. For example:

```json
{ "message": "Arcfield A14 touchpad" }
```

These registrations call the same validated tasks through loopback-only development tooling. Use synthetic fixtures because the Developer UI stores local traces under the optional package's ignored `.genkit/` directory. It has no Supabase session or model provider. This optional lockfile still contains inherited Genkit advisories. Installing it is unnecessary for the Next.js application, tests or production build. [Genkit Developer UI](https://genkit.dev/docs/js/devtools/)

## Pretrained provider readiness

The default mode is **Local guidance**. The server accepts `PARTLINK_ASSISTANT_PROVIDER=gemini-free-approved` as an explicit operator opt-in. Set it only after confirming that the existing Gemini credential belongs to an eligible free-tier project without billing and that the model is available to that project. The existing `GEMINI_API_KEY` is read only after opt-in. The application uses Gemini 3.1 Flash-Lite at Google's fixed HTTPS API origin. The Developer UI always uses synthetic local guidance. [Gemini pricing and data use](https://ai.google.dev/gemini-api/docs/pricing) · [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)

Model-assisted guidance runs only for a verified signed-in account with multiple eligible hints on public repair evidence. The provider receives the task enum, allowed hint enums, and a bounded result count. It receives no user message, account or part identifiers, private catalogue rows, sourcing requests, estimates, or tool permissions. A validated model reply can select one predefined hint. PartGraph determines the result and supporting evidence. Controlled test adapters leave the result labeled **Local guidance**. The local tests simulate transport responses with synthetic credentials.

The transport uses one non-streaming request, a 64-token generation limit, an 8 KB response cap, a 1.2-second deadline, and a 12-attempt-per-minute limit per instance. Failed, throttled, timed-out, and invalid replies leave deterministic guidance available. The API key is sent as a header. The transport refuses redirects and bypasses caching. Account eligibility and live inference remain unverified.

## Historical Phase 9D verification

The original synthetic fixtures passed eight of eight task selections and eight of eight structured outputs. Tests exercised a conditional result, evidence-preserving fit, exclusion of a documented mismatch, an accepted offer calculation of UGX 175,000, a rejected unauthorized request, and local fallback when a controlled adapter failed or timed out. The model interface received no private content even when an imported record contained instructions. An injected host OpenTelemetry tracer received zero calls. No real model inference or supplier data was used.

Twenty-four warm in-process runs alternating identification and compatibility took 1.9 ms at p50 and 3.9 ms at p95. These runs exclude network access, server start and browser rendering.

Sixteen warm requests to the local production endpoint took 19.5 ms at p50 and 62.3 ms at p95. This check included JSON validation and response handling. The API returned `noindex, nofollow` and the developer action route returned HTTP 404.

Across all built JavaScript chunks, the client total increased from 401,745 to 408,294 gzip bytes. The assistant page chunk was 4,378 gzip bytes. The API deployment trace referenced about 11.0 MB of files before compression. The built browser chunks contained no Genkit runtime. The npm lockfile gained 617 package entries, including 465 marked for runtime, mostly from the Genkit SDK, CLI and their peer dependencies.

Desktop and mobile assistant screenshots are in `artifacts/phase9d/`. The desktop capture shows the configuration question before a verdict. The 390-pixel mobile capture shows the documented alternative with its evidence expanded.

All 93 Node tests, lint, typecheck, and the Next.js production build passed. All 39 distinct Chromium scenarios passed across the standard run, two focused reruns, and two isolated PostgreSQL scenarios. The focused reruns verified the corrected supplier-name fixture and the assistant's account guard. The isolated sourcing checks covered offer selection, revoked access, RepairIQ transfer and History persistence.

## Phase 9D.1 dependency review

The updated lockfile reports zero critical findings, with 6 high and 59 moderate findings in the runtime audit and 10 high and 59 moderate findings in the full audit. The four development-only high package entries are `genkit-cli`, `@genkit-ai/telemetry-server`, `@genkit-ai/tools-common`, and `@asteasolutions/zod-to-openapi`. These entries inherit the Zod finding through the developer tools. The Developer UI, reflection service, and trace collector bind to loopback. Keep these services local and use synthetic inputs.

| Original high package entry | Reachability and resolution |
| --- | --- |
| `zod` | PartLink's request, response, and model validators now use `4.6.7`, above the advisory's fixed version of `4.6.6`. Genkit core still requires Zod 3 and retains a nested `3.25.76` with no compatible fix. The public assistant passes bounded, validated inputs to the existing Genkit actions through JSON Schema. The nested copies remain flagged. |
| `@genkit-ai/next` | The package and its inherited findings were removed. The application route performs its own session, deadline, output validation, and safe error handling. |
| `@genkit-ai/core` | This is an inherited finding through nested Zod and OpenTelemetry. Keep the request byte and collection bounds, Genkit tracing disabled, and development interfaces outside the deployed app. |
| `@opentelemetry/propagator-jaeger` | Genkit's runtime tree includes `1.25.1`. The advisory requires active Jaeger propagation. PartLink registers no Jaeger propagator and disables Genkit instrumentation and telemetry export in production. Verify whether the hosting platform extracts Jaeger headers before the application handler. The compatible upstream dependency range excludes the patched `2.9.0`. |
| `@opentelemetry/core` W3C Baggage | The runtime tree contains affected `1.25.1` and `1.30.1` copies. Genkit's app-level telemetry suppression does not verify host behavior before the route handler. Determine whether the host extracts W3C Baggage and what version and limits apply before releasing. [Baggage advisory](https://github.com/advisories/GHSA-8988-4f7v-96qf) |
| `@opentelemetry/sdk-trace-node` | The pinned 1.x SDK inherits the affected Jaeger path and other OpenTelemetry findings. No supported patch within Genkit's pinned stack reaches Jaeger `2.9.0`. Review the host telemetry setup before deployment and re-audit when Genkit publishes a supported upgrade. |

The new audit also categorizes `genkit` and `@genkit-ai/ai` as high through inherited findings. The accompanying `uuid` advisory is moderate and requires affected UUID operations with a supplied buffer. Assistant requests supply neither UUID output buffers nor model plugins to Genkit. npm proposes major downgrades for some inherited findings. The checkpoint retains supported versions of Genkit and its CLI. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [OpenTelemetry advisory](https://github.com/advisories/GHSA-45rx-2jwx-cxfr) · [UUID advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq)

The reviewed application entry points were the [assistant POST boundary](../src/app/api/assistant/route.ts#L22), [Genkit initialization](../src/assistant/engine.ts#L51), and [provider transport](../src/assistant/gemini.ts#L20).

Phase 9D.1 passed 95 unit tests, 14 focused Chromium scenarios, lint, typecheck, and the production build. The browser scenarios covered the guest repair, the HTTP `429` response and bounded retry, private catalogue isolation, signed-in repair and synchronization, and supplier workflows backed by isolated PostgreSQL. The Developer UI listed nine structured actions and ran the synthetic guide in local mode. The production-mode developer route returned `404`. A scan of 56 built browser chunks found no synthetic credential or provider markers.
