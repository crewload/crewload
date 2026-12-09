# crewload

A radar of AI coding agents that runs on the developer's own machine. It reads local session
data, shows it on a page served from 127.0.0.1, and itself sends nothing over the network.

## Commands

- `npm run build` builds the modules `packages/map` and `packages/kit`, compiles `src/` to `dist/`, then copies the `.js` of each module build into `dist/map/` and `dist/kit/` and the two faces of the page with their licence into `dist/assets/fonts/` (`scripts/copy-modules.mjs`); `src/` imports them as `#kit`, `#kit/sheets` (the strings of the sheets and of the theme script, made by `scripts/build-kit-sheets.mjs` inside `build:kit`) and `#map`. The `bin` target is `dist/bin.js`.
- `npm test` builds and runs the Vitest set; `npm run test:net` runs the network guard suite.
- `npm run lint`, `npm run typecheck`, `npm run check:invariants`, `npm run check:pack`, `npm run check:paths`.
- `.husky/pre-commit` and `.husky/pre-push` run these; CI (`.github/workflows/ci.yml`) runs the same set.

## Rules

- Crewload itself sends nothing over the network: it connects only to 127.0.0.1, and has no telemetry. `test/net-guard.mjs` fails any other attempt.
- No runtime dependencies, no install scripts, no native addons in the package.
- Never rank people, never vote on estimates, never keep a field about a person.
- Every user path in `docs/e2e-paths.catalogue.json` has a test whose title carries its `@path:<id>` tag.
- A bug fix comes with a test that fails on the old code.
- No skipped tests, no `only`. A failing test is fixed, not silenced.
- `package.json` has no `private` key since the publish card (0.1.0); `npm publish` is done by the owner, never by an agent.

## Style

- TypeScript, ES modules, Node 22 or newer. Relative imports carry the `.js` extension.
- Plain English in comments and messages; no links to anything outside this repository.
