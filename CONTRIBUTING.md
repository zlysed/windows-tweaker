# Contributing

1. Fork, create a branch, run `npm ci`.
2. Before opening a pull request run `npm run typecheck`, `npm test` and `npm run test:ui`.
3. Keep pull requests focused and describe how you tested on Windows.

## Rules for Windows tweaks

- Per-user (`HKCU`) only, added to the allow-list in `src/main/windows/definitions.ts`.
- Always reversible through the backup mechanism, always confirmed by the user.
- No changes to security features (Defender, firewall, UAC, updates) and no shell command strings.
