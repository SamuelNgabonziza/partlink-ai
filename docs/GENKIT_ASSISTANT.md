# Phase 9D repair assistant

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

## Developer UI

Use Node 24 and the project's normal `npm ci` workflow. Run `npm run genkit:dev` and open the [local Genkit Developer UI](http://127.0.0.1:4000/). Choose `partlink-guide` and run:

```json
{ "message": "Arcfield A14 touchpad" }
```

The loopback development runtime has eight domain flows and the guide. Its inputs should be synthetic because the local Developer UI stores development traces under ignored `.genkit/`. It uses no Supabase account session or provider. The Next.js process disables Genkit reflection and uses a no-op tracer for assistant flows, including under a host-provided OpenTelemetry collector. [Genkit Developer UI](https://genkit.dev/docs/js/devtools/)

The dependencies are Genkit and its official Next.js adapter `1.44.0`, Zod `3.25.76`, and the OpenTelemetry API `1.9.1` already used by Genkit. The Genkit CLI `1.46.0` is development-only. The server model interface accepts only enums and a result count and can select among predefined explanatory hints. No provider is configured. The assistant runs deterministic local guidance, so inference spend is $0. Test adapters simulate model failures and malformed output. [Genkit flows](https://genkit.dev/docs/js/flows/) · [Next.js integration](https://genkit.dev/docs/js/app-frameworks/nextjs/)

## Verification

The original synthetic fixtures passed eight of eight task selections and eight of eight structured outputs. Tests exercised a conditional result, evidence-preserving fit, exclusion of a documented mismatch, an accepted offer calculation of UGX 175,000, a rejected unauthorized request, and local fallback when a controlled adapter failed or timed out. The model interface received no private content even when an imported record contained instructions. An injected host OpenTelemetry tracer received zero calls. No real model inference or supplier data was used.

Twenty-four warm in-process runs alternating identification and compatibility took 1.9 ms at p50 and 3.9 ms at p95. These runs exclude network access, server start and browser rendering.

Sixteen warm requests to the local production endpoint took 19.5 ms at p50 and 62.3 ms at p95. This check included JSON validation and response handling. The API returned `noindex, nofollow` and the developer action route returned HTTP 404.

Across all built JavaScript chunks, the client total increased from 401,745 to 408,294 gzip bytes. The assistant page chunk was 4,378 gzip bytes. The API deployment trace referenced about 11.0 MB of files before compression. The built browser chunks contained no Genkit runtime. The npm lockfile gained 617 package entries, including 465 marked for runtime, mostly from the Genkit SDK, CLI and their peer dependencies.

Desktop and mobile assistant screenshots are in `artifacts/phase9d/`. The desktop capture shows the configuration question before a verdict. The 390-pixel mobile capture shows the documented alternative with its evidence expanded.

All 93 Node tests, lint, typecheck, and the Next.js production build passed. All 39 distinct Chromium scenarios passed across the standard run, two focused reruns, and two isolated PostgreSQL scenarios. The focused reruns verified the corrected supplier-name fixture and the assistant's account guard. The isolated sourcing checks covered offer selection, revoked access, RepairIQ transfer and History persistence.

The runtime audit identified an older Windows `cross-spawn` advisory, patched in the lockfile at `7.1.2`. The current Genkit dependency set still includes Zod 3 and OpenTelemetry advisories. The application caps request sizes and collection counts before Zod, disables external tracing, and does not expose developer routes. Recheck the upstream dependency findings before production release. [Zod advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [OpenTelemetry advisory](https://github.com/advisories/GHSA-45rx-2jwx-cxfr)
