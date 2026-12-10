# Shared web/mobile domain code

Pure TypeScript with no React, DOM runtime or native dependency. Both apps consume the source directly through their bundlers.

- `types.ts`: existing web contracts, preserved through the web's compatibility re-export.
- `http.ts`: API errors, response parsing, injected token/fetch adapters.
- `bookmarks.ts`: corruption-safe bookmark parsing/toggling, used by browser storage and the native async storage adapter.
- `local-development.ts`: strict local origin/path validation for the development mobile client.

Keep React web UI in `client/`, React Native UI in `mobile/`. Inject storage and authentication instead of accessing `window` or native modules here.
