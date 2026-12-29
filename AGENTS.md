# Repository Guidelines

## Project Structure

`server.js` starts Express and serves `public/`. Keep HTTP handlers in `routes/` and reusable business logic in `lib/`. The browser uses `public/index.html`, `public/js/app.js`, and `public/css/style.css`. Settings live in `config.js`.

`data/seed.json` is the synthetic starter dataset. The runtime database defaults to `data/db.json` and is ignored by Git. Preserve existing business data.

## Development

- Run `npm ci` to install the locked dependencies.
- Run `npm start` to start the local server on port 3000. Set `PORT` to use another port.
- Run `npm test` to execute the built-in Node.js test suite.

## Coding Style

Use CommonJS, two-space indentation, semicolons, and single-quoted strings. Follow the existing route handlers and use `camelCase` for functions and variables. Keep API paths lowercase and resource-oriented.

## Testing

Add focused `*.test.js` files under `test/` using `node:test` and `node:assert`. Workflow tests must use temporary, synthetic data through `SHOPLEDGER_DB_PATH`. Cover checkout, invoice totals, inventory, and ledger effects when changing billing behavior.

## Security and Data

Never commit `data/db.json`, credentials, or real customer records. The export endpoint requires `SHOPLEDGER_ADMIN_KEY`. Keep the default loopback binding for local development. The application has no user authentication, so add access controls before exposing it to a network.

## Changes and Reviews

Use short imperative commit subjects. Pull requests should describe behavior and data changes, report checks performed, and include screenshots for visible UI changes. Keep the checkout and invoice calculations aligned and preserve saved pricing snapshots.
