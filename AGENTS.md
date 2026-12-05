# Repository Guidelines

## Project Structure & Module Organization

ShopLedger is a small Node.js/Express application. `server.js` assembles the app and mounts handlers from `routes/`; business logic lives in `lib/` (pricing, tax, inventory, orders, ledger, reports, and related helpers). The browser UI and static assets are under `public/` (`index.html`, `js/`, and `css/`). `data/db.json` is the local JSON store. `config.js` holds port, shop, tax, inventory, and coupon settings. There is no separate test directory today.

## Build, Test, and Development Commands

- `npm install` installs the dependencies declared in `package.json`.
- `npm start` runs the server at `http://localhost:3000` (or the configured `PORT`).
- `npm test` is currently a placeholder that exits with an error; no test suite is configured. Do not treat it as a passing verification command.

## Coding Style & Naming Conventions

Use the existing CommonJS style (`require` and `module.exports`) and match the repository's two-space indentation, single quotes, semicolons, and `var` declarations. Keep route modules named for their resource (for example, `routes/products.js`) and reusable domain logic in focused `lib/` modules. Use camelCase for functions and variables. Keep API handlers thin and put calculations or persistence behavior in `lib/` where practical.

## Data & Configuration

The JSON store is mutable local application data. Avoid committing incidental changes to `data/db.json`; preserve its shape and use `lib/store.js` for reads and writes. Keep environment-specific settings out of source control; use the existing `config.js` pattern and environment variables for deployment-specific values.

## Testing Guidelines

No framework or coverage requirement is configured. For changes, manually exercise the affected screen or `/api` route with representative valid and invalid input, and inspect the JSON data changes when persistence is involved. If adding automated tests, document the runner and expose it through `package.json`.

## Commit & Pull Request Guidelines

The available history contains only an `Initial commit`, so no established commit message convention can be inferred. Use short imperative subjects, such as `Fix stock reservation checks`. PRs should explain the behavior change, list relevant manual or automated checks, link any related issue, and include screenshots for visible UI changes.
