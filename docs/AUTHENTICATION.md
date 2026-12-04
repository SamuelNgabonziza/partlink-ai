# PartLink AI authentication

Phase 5C connects the account screens to Supabase Auth and the Phase 5B account tables. The workspace at `/` and product page at `/about` can be opened without a session. Guest lookup, OCR and opt-in history remain device-local. Signing in writes only submitted account information. The protected account workspace adds explicit saves and selective imports. Its proposed database migration requires separate hosted approval. See the [synchronization guide](CLOUD_SYNCHRONISATION.md).

## Routes

| Route | Purpose |
| --- | --- |
| `/account/workspace` | Owner-scoped repair history, saved devices, explicit import and synchronization settings |
| `/auth/sign-in` | Password sign-in, expired-session guidance and sign-out confirmation |
| `/auth/sign-up` | Email and password registration with a workspace selection |
| `/auth/verify` | Confirmation and resend, recovery request acknowledgement and invalid-link guidance |
| `/auth/forgot` | Request a password recovery email |
| `/auth/callback` | Exchange a Supabase PKCE code using the browser's original verifier |
| `/auth/callback/google` | Complete the optional Google PKCE flow and continue to the account |
| `/auth/confirm` | Validate a supported token-hash link on explicit form submission |
| `/auth/reset` | Set a new password using a verified, recent recovery session |
| `/onboarding` | Create an owner-scoped profile or continue to the local workspace |
| `/account` | Edit a profile, review account information and sign out |

## Local configuration and email

Supply `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in ignored `.env.local`. For the hosted development project, set `PARTLINK_AUTH_ORIGIN=http://localhost:3000`, run the app on port 3000 and open exactly `http://localhost:3000` in your browser. Use HTTPS on a deployed origin. The account forms enable their controls when the React form is ready. The guest workspace also works without Auth configuration.

Phase 5C.1 verified that the hosted Site URL is `http://localhost:3000` and added the single approved redirect `http://localhost:3000/auth/callback`. Email Auth and public signup are enabled, with required email confirmation, the default templates, and Supabase's built-in SMTP. The URL settings were verified after reloading the dashboard.

| Flow | Application entry | Email callback | Completion |
| --- | --- | --- | --- |
| Registration and resend | `/auth/sign-up`, `/auth/verify` | `http://localhost:3000/auth/callback` | `/account`, or `/onboarding` for a new profile |
| Password recovery | `/auth/forgot` | `http://localhost:3000/auth/callback` | `/auth/reset` |

Open confirmation and recovery links in the same browser profile and on the same local hostname that requested them. PKCE uses a browser-bound verifier. `/auth/reset` is an internal destination after exchange. A different origin or later HTTPS deployment needs a separately approved exact redirect and matching `PARTLINK_AUTH_ORIGIN`. [Redirect URL guidance](https://supabase.com/docs/guides/auth/redirect-urls) · [Password authentication](https://supabase.com/docs/guides/auth/passwords)

The built-in email service sends to addresses belonging to the Supabase organization and is limited to two messages per hour. Live testing will begin once an eligible test inbox or a separately approved SMTP test environment is available. A free SMTP capture service such as Mailtrap Email Sandbox can verify email generation and callback behavior without delivery to a real mailbox. A free-tier sender such as Resend with an existing verified sender domain can exercise actual mailbox delivery. Both require separate approval before configuration. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Mailtrap plans](https://mailtrap.io/pricing/?tab=email-sandbox) · [Resend plans](https://resend.com/pricing)

For a controlled live run, reserve one email for registration and one for recovery. Verify pre-confirmation sign-in refusal, confirmation, onboarding, persistent sessions, profile editing, sign-out, recovery and login with the updated password. Use separately authorized sends in a later quota window for fresh technician and supplier accounts. Capture status and route paths without query strings. Keep credentials and email links out of logs, screenshots and Git. Clean up by exact IDs created in the run. The browser regression suite uses a loopback test service and sends no emails.

For a later approved custom-template configuration, confirmation can link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` and recovery can use `type=recovery`. The page asks the user to continue before consuming the one-time token. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## Optional Google Sign-In

The sign-in page can start Google OAuth through the existing Supabase server client. The dedicated app callback consumes the browser-bound PKCE flow and shares the existing account and onboarding logic. Google profile metadata does not grant application roles. The provider button uses Google's pre-approved artwork in the existing PartLink sign-in shell. [Supabase Google guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Google branding](https://developers.google.com/identity/branding-guidelines)

| Setup area | Development value |
| --- | --- |
| Google Auth Platform branding | App name `PartLink AI`. Choose an owner-controlled support email and developer contact. |
| Google Auth Platform audience | External, Testing. Add the Google accounts you will use as test users. |
| Google Auth Platform data access | `openid`, `https://www.googleapis.com/auth/userinfo.email`, `https://www.googleapis.com/auth/userinfo.profile`. |
| Google OAuth client type | Web application. Use a descriptive name such as `PartLink AI Web`. |
| Google Authorized JavaScript origins | `http://localhost:3000` |
| Google Authorized redirect URI | `https://zfbetdpwvkszwslmcrgp.supabase.co/auth/v1/callback` |
| Supabase Google provider | Enter the OAuth client ID and secret in the Google provider settings. Keep nonce validation enabled. |
| Supabase Redirect URLs | Add `http://localhost:3000/auth/callback/google` alongside the existing email callback. |
| Ignored local environment | Set `PARTLINK_AUTH_ORIGIN=http://localhost:3000` and `PARTLINK_GOOGLE_SIGN_IN_ENABLED=1` after provider and callback setup. Open the app on `http://localhost:3000`. |

Keep the Google client secret in Supabase provider settings. For an approved HTTPS host, add that exact origin in Google, add its exact `/auth/callback/google` and any approved email callback to Supabase, and set the deployed `PARTLINK_AUTH_ORIGIN` to the HTTPS origin. Keep the Google redirect URI pointed at the Supabase callback. Guest access remains available with the feature disabled or before provider setup.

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
