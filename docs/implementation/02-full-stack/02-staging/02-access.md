# 02 · Staging Staff Access and Server Credentials

[Staging v1.0](v1.0/README.md) · Previous: [Database trial](01-database.md) · Next: [Backend and API](03-backend.md)

This guide covers the original Vercel pilot in its separate Firebase project. For current release access checks, use the [release rehearsal](05-rehearsal.md).

## Start when

The staging project and database exist, and the owner approves enabling test authentication.

## Tools and steps

1. In Firebase Console, enable the approved sign-in method for staging. Configure the allowed local sign-in origin and callbacks for the chosen flow. Create synthetic staff identities and map them to representative roles, disabled accounts, and record scopes.
2. Give the backend a dedicated staging service identity with only the permissions needed for the server's Firebase operations. Keep its credentials in protected server-side environment settings. On Google-hosted staging, use the runtime service identity and managed secrets.
3. Verify staging uses its own Firebase project and configuration. Ensure production IDs, secrets, and service identities are absent. Keep SQL Connect business operations unavailable to direct browser clients.

[Firebase Admin SDK](https://firebase.google.com/docs/admin/setup) · [SQL Connect access controls](https://firebase.google.com/docs/sql-connect/authorization-and-security)

## Verify

Sign in with allowed, restricted, and disabled test users. Test a wrong-project identity and a role change during an active session. Verify logs and browser requests expose no server credentials. Record role checks and the identities granted access, without recording credentials.
