# Zaimu Google Sign-In setup (pending configuration)
Canonical origin: https://myzaimu.vercel.app

## Google Auth Platform
Create a free Google Cloud project, e.g. Zaimu Auth, under the owner account. Do not enable billing or unrelated APIs.
Configure Branding (Zaimu), Audience (External, Testing for UAT, add only the two authorized personal accounts), Data Access (openid, email, profile only).
Create an OAuth client of type Web application:
- Name: Zaimu Web
- Authorized JavaScript origin: https://myzaimu.vercel.app
- Authorized redirect URI: https://ebtnnltsufoddiovtnya.supabase.co/auth/v1/callback
Copy the Client ID and Client Secret directly into the Google provider configuration in the Zaimu Supabase dashboard. Never send the secret through chat or commit it to GitHub. Keep nonce checks enabled.

## Supabase Auth configuration
Site URL: https://myzaimu.vercel.app
Exact allowed redirect URL (planned app route): https://myzaimu.vercel.app/auth/callback
Enable Google provider, disable other sign-in methods and anonymous sign-ins. Before public activation, implement invite-only account creation or verified-email allowlist via a supported Auth hook; household RLS is a separate mandatory authorization layer. Never infer membership from Google profile metadata. Do not use broad redirect wildcards or request Drive access during normal sign-in. The dedicated backup account is not a household member.
Do not test with real data yet. The callback route and SSR cookie/session code still need to be implemented, reviewed and tested.

## Release gates
Verify owner and invited member access, unauthorized identity rejection, callback/PKCE, session expiry and sign-out, revoked membership, payment RPC using the real user JWT, and backup/restore before real financial records.
Testing status: Google provider and callback have not been configured or tested. Google Cloud settings require an owner-operated console; current connector does not expose these settings.
Docs: https://supabase.com/docs/guides/auth/social-login/auth-google
https://supabase.com/docs/guides/auth/redirect-urls
