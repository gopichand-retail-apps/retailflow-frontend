# RetailFlow Frontend — Agent Facts

- **Purpose:** Point-of-sale UI for the RetailFlow synthetic store: basket and checkout with quoted totals,
  returns with disposition, receipts, offline cash drafts, settings. Synthetic data only; no real payments.
- **Stack:** React 19, TypeScript (strict), Vite 8, Zod, Vitest, Playwright; Node `24.15.0` (`.nvmrc`).
- **Ports:** Vite on `http://127.0.0.1:5001`, API on `http://127.0.0.1:5002`. Playwright uses `5003` / `5004`
  (`RETAILFLOW_E2E_FRONTEND_PORT` / `RETAILFLOW_E2E_API_PORT`); never the owner's 5001 / 5002.
- **Content model:** `public/retailflow-model.json`, fetched with `cache: "no-store"` and validated with Zod; a
  bundled copy renders if it fails. All UI copy and synthetic labels live in the model.
- **API selection:** `VITE_IS_MOCK` (default `true`) picks `VITE_MOCK_API_BASE_URL` or `VITE_REAL_API_BASE_URL`.
- **Money:** integer minor units (cents). Prices, stock, totals and permissions are authoritative in the backend.
- **Commands (`npm.cmd`):**
  - `ci`, `run dev`, `run build`
  - `run format:check`, `run lint`, `node node_modules/typescript/bin/tsc -p tsconfig.app.json --noEmit`
  - `test -- --coverage` (Vitest, 90% gates), `audit`
  - `run test:e2e` with `VITE_IS_MOCK=true`, then `false` (needs the sibling `../retailflow-backend`)
- **Docs:** [README.md](README.md), [docs/architecture.md](docs/architecture.md), API contract
  [../retailflow-backend/openapi.json](../retailflow-backend/openapi.json), historical blueprint
  [docs/history/agents-blueprint.md](docs/history/agents-blueprint.md) (not normative).
