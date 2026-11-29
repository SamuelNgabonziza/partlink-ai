# PartLink AI authentication

Phase 5C connects the account screens to Supabase Auth and the Phase 5B account tables. The workspace at `/` and product page at `/about` can be opened without a session. PartVision OCR, PartGraph lookup, PartRadar manual enquiries, RepairIQ estimates and PartAdapt opt-in history remain device-local. Signing in writes only submitted account information. Cloud repair synchronization is Phase 5D work.

## Routes

| Route | Purpose |
| --- | --- |
| `/auth/sign-in` | Password sign-in, expired-session guidance and sign-out confirmation |
| `/auth/sign-up` | Email and password registration with a workspace selection |
| `/auth/verify` | Confirmation and resend, recovery request acknowledgement and invalid-link guidance |
| `/auth/forgot` | Request a password recovery email |
| `/auth/callback` | Exchange a Supabase PKCE code using the browser's original verifier |
| `/auth/confirm` | Validate a supported token-hash link on explicit form submission |
| `/auth/reset` | Set a new password using a verified, recent recovery session |
| `/onboarding` | Create an owner-scoped profile or continue to the local workspace |
| `/account` | Edit a profile, review account information and sign out |

## Local configuration and email

Supply `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in ignored `.env.local`. Set `PARTLINK_AUTH_ORIGIN=http://127.0.0.1:3000` when using the default development launcher or substitute the exact trusted origin you open in your browser. Use HTTPS on a deployed origin. The server uses runtime values and refuses a non-publishable key. The local workspace works without Auth configuration. The account forms enable their controls when the React form is ready.

On 29 November 2026, the hosted Auth settings endpoint confirmed email auth, public signup and required email confirmation. The project's URL configuration listed `http://localhost:3000` as Site URL and an empty redirect allowlist. The email dashboard showed default templates and built-in SMTP. Use a separately approved settings change and a controlled eligible inbox before live testing.

1. Add the exact `http://127.0.0.1:3000/auth/callback` redirect for local testing. If you deliberately use a different localhost origin or port, use that same origin in the browser, environment and redirect allowance. Default PKCE confirmation and recovery links must be opened in the same browser profile that requested them.
2. Keep email confirmation enabled. With built-in SMTP, test with a mailbox authorized by the Supabase organization and respect its current project limit of two emails per hour. Public delivery requires an approved SMTP configuration. [Supabase SMTP guidance](https://supabase.com/docs/guides/auth/auth-smtp)
3. For an approved deployed environment, set the exact HTTPS Site URL and callback allowance. If custom templates are approved, confirmation can link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` and recovery to the same path with `type=recovery`. The page asks the user to continue before consuming the token. Make sure the template targets the intended app origin. [Redirect URL guidance](https://supabase.com/docs/guides/auth/redirect-urls) · [Email template guidance](https://supabase.com/docs/guides/auth/auth-email-templates)

For a controlled live run, register using an authorized test inbox, check sign-in before confirmation, confirm, finish onboarding, reload, sign out, then test recovery and password update. Record results without inbox contents, links, tokens or password material. Remove only data and accounts expressly created for that run. Phase 5C's browser suite uses a loopback test service and sends no emails.

## Identity and authorization

A server-only instance of the official Supabase SSR SDK uses HttpOnly, SameSite=Lax, host-scoped cookies. HTTPS origins set Secure. A Next.js proxy refreshes existing sessions on the protected route group. It never makes an authorization decision. Protected pages and sensitive mutations call Auth's `getUser` independently and use the verified identity for profile filters. Account reads and callbacks use private, no-store responses. The guest routes stay static and make no Auth requests at startup. [Supabase SSR integration](https://supabase.com/docs/guides/auth/server-side/nextjs)

Registration and recovery use the environment's fixed callback origin. Callback code and token-hash inputs are bounded and destinations are fixed internal routes. Development logs omit server action arguments and the two query-bearing callback paths. Apply the same redaction at any deployment proxy. Recovery uses a short-lived HttpOnly marker bound to the issued access token. Logout revokes the current refresh session and clears cookies. Next.js Server Actions check request origin by default. Validation and public error handling keep upstream responses and credentials out of user-facing errors. Signup, resend and recovery use generic outcomes for address eligibility.

| Selection | Workspace guidance | Database behavior |
| --- | --- | --- |
| Consumer | Device identification and compatibility lookup | Own profile through Phase 5B RLS |
| Technician | Local repair, sourcing and quotation tools | Own profile through Phase 5B RLS |
| Supplier | Business display name and optional component interest | Own profile. Business details in `supplier_profiles` are editable only for a role and profile provisioned by a trusted operator. Request participation controls any sourcing access. |

Account type and component interest are allowlisted Auth user metadata for presentation. `account_roles` remains the authoritative role source. Forms never write role records or accept a user ID. The profile insert uses the database's `auth.uid()` default. Updates use the confirmed identity and the applicable RLS and column grants. A profile edit can save the display name before an independent business name or metadata request fails. The response identifies the partial save and the user can retry. The UI makes no verification claims for any role.

## Verification commands

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:browser -- tests/browser/auth.spec.ts
```

The browser runner forces Auth and Data API requests to a fresh loopback stub. The hosted settings check and database authorization inventory are read-only evidence. See the [Phase 5C work log](PHASE_5C_WORK_LOG.md) for results and limits.
