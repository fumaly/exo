# Security Policy

## Supported versions

@fumaly/exo is in 0.x. Security fixes are applied to the latest released minor line only.

## Reporting a vulnerability

Please report vulnerabilities privately:

1. Open a GitHub security advisory at https://github.com/fumaly/exo/security/advisories/new, or
2. Email the details to the repository owner via GitHub.

Please include a minimal reproduction and affected versions. Do **not** open public issues for vulnerabilities. You will get an acknowledgment within a few days; fixes ship in patch releases with credit (unless you prefer otherwise).

## Security model (v0.1.0)

The framework enforces the following by design:

- **HTML escaping**: all rendered text and attribute values are escaped server-side.
- **No raw HTML injection**: `dangerouslySetInnerHTML` is not supported; there is no bypass of the serializer.
- **URL policy**: `javascript:`/`vbscript:` URLs are refused; `data:` URLs are allowed only for `image/*` and `font/*`.
- **Event handlers** are never serialized into server HTML.
- **Static file serving** resolves paths inside its root (traversal attempts are rejected) and rejects null bytes; responses include `X-Content-Type-Options: nosniff`.
- **Request bodies** are limited (1 MiB default) with `413` responses beyond the limit.
- **Server/client boundary**: Node builtins, `@fumaly/exo/server` and API route modules cannot be imported from browser-bundled code — builds fail with an error instead.
- **Production error responses** never include stack traces or internal messages.

## Scope notes

- @fumaly/exo has no database layer, session handling or authentication — those concerns belong to your app.
- The 1 MiB default body limit is a framework default for API routes, not a general DDoS defense; put a reverse proxy in front for that.
