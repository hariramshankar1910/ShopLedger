# ShopLedger

ShopLedger is a local point of sale and Khata credit ledger for a small retail or wholesale shop. It combines a browser interface with a Node.js and Express API, GST calculations, printable invoices, and a JSON data store.

## Features

- Browse and search products, view sellable stock, and build a bill.
- Preview coupons and GST by HSN slab, then place cash, UPI, or Khata orders.
- Print invoices with the checkout figures and review GST reconciliation.
- View and cancel orders, restore stock, and track customer credit and settlements.
- View revenue, stock, receivables, and recent activity on the dashboard.

## Prerequisites

- Node.js 20 or newer and npm
- A modern browser
- Git is optional for running the application

## Install and run

From the repository directory, run the following commands.

```sh
npm ci
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Stop the server with Ctrl+C. The health endpoint is available at `/health`.

On first use, ShopLedger copies the synthetic `data/seed.json` into `data/db.json` if the database does not exist. An existing database is preserved. The demo includes products, a credit account, and example orders.

To try a bill, select a product quantity, enter `WELCOME` or another eligible coupon, and place an order. Open the invoice from the confirmation or Order History. Use Customer Khata to record a payment and Inventory & GST Audit to review reconciliation.

## Configuration

Set environment variables in your shell before starting the server. The application does not load a `.env` file automatically.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port, default 3000 |
| `HOST` | Listen address, default `127.0.0.1` |
| `SHOPLEDGER_DB_PATH` | Optional path to the JSON database |
| `SHOPLEDGER_SHOP_NAME` | Shop name on invoices |
| `SHOPLEDGER_SHOP_ADDRESS` | Shop address |
| `SHOPLEDGER_SHOP_PHONE` | Shop phone |
| `SHOPLEDGER_SHOP_GSTIN` | Shop GSTIN |
| `SHOPLEDGER_SHOP_STATE` | Shop state and code |
| `SHOPLEDGER_ADMIN_KEY` | Enables the database export endpoint when set |

For example, in PowerShell

```powershell
$env:PORT = '3001'
$env:SHOPLEDGER_SHOP_NAME = 'My Store'
npm start
```

GST slabs and coupon rules are in `config.js`. New orders save the checkout calculation so later rule changes do not alter their invoice figures. Older orders use current rules for line details and retain recorded ledger totals. Review the warning on any older order whose breakdown differs.

## Tests

```sh
npm test
```

The built-in Node.js test runner covers pricing, invoices, stock, cancellation, credit, settlements, date filters, and API access checks. Workflow tests create and remove a temporary database and use an available loopback port. They do not modify `data/db.json`.

## Data and security

This release is intended for a trusted local workstation. The POS routes do not provide user accounts or role-based access. Keep the default loopback binding unless you add appropriate authentication, TLS, and access controls. The export endpoint `GET /api/admin/export` requires the `x-admin-key` header matching `SHOPLEDGER_ADMIN_KEY` and is disabled when the key is unset.

Keep real customer and transaction data private. `data/db.json` is ignored by Git and should be backed up securely. If it was already committed, remove it from the repository and review its history for sensitive data. Configure the shop identity and verify tax settings before issuing real invoices. The JSON store supports one server process and is unsuitable for concurrent writers.

## Project layout

- `server.js` starts Express and serves the browser UI.
- `routes/` contains API handlers and `lib/` contains pricing, tax, inventory, ledger, invoice, and storage logic.
- `public/` contains the browser interface.
- `data/seed.json` contains synthetic starter data.
- `test/` contains the Node.js tests.
- [Architecture diagram](docs/architecture.svg) maps the main modules.
