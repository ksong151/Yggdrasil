# Architecture

A Next.js app behind the corporate SSO proxy. All writes go through the
platform API via `@acme/api-client`; the console has no database of its own.
