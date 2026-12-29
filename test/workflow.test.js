'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

let directory;
let dbPath;
let server;
let baseUrl;

function fixture() {
  return {
    nextOrderId: 1001,
    nextSettlementId: 501,
    products: [
      { id: 1, sku: 'TEST-1', name: 'Rice', hsn: '1006', price: 100, stock: 3, reserved: 1 },
      { id: 2, sku: 'TEST-2', name: 'Ghee', hsn: '0405', price: 200, stock: 10, reserved: 0 },
      { id: 3, sku: 'TEST-3', name: 'Tea', hsn: '0902', price: 1000, stock: 10, reserved: 0 }
    ],
    customers: [
      { id: 1, name: 'Test Account', creditLimit: 2000, openingBalance: 0, totalBilled: 500, totalSettled: 0 }
    ],
    orders: [],
    settlements: [],
    auditLog: []
  };
}

async function request(url, method = 'GET', body, headers = {}) {
  const response = await fetch(baseUrl + url, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return {
    status: response.status,
    body: response.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
  };
}

before(async function () {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shopledger-test-'));
  dbPath = path.join(directory, 'db.json');
  process.env.SHOPLEDGER_DB_PATH = dbPath;
  process.env.SHOPLEDGER_ADMIN_KEY = 'test-only-key';
  const app = require('../server');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

beforeEach(function () {
  fs.writeFileSync(dbPath, JSON.stringify(fixture()));
});

after(async function () {
  if (server) await new Promise(function (resolve) { server.close(resolve); });
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

test('starts with a health endpoint and serves the browser UI', async function () {
  assert.deepStrictEqual((await request('/health')).body, { status: 'ok' });
  const page = await request('/');
  assert.strictEqual(page.status, 200);
  assert.match(page.body, /ShopLedger/);
  assert.strictEqual((await request('/js/app.js')).status, 200);
});

test('creates a synthetic demo store when the database is missing', async function () {
  fs.unlinkSync(dbPath);
  const products = await request('/api/products');
  assert.strictEqual(products.status, 200);
  assert.ok(products.body.length > 0);
  assert.match(products.body[0].sku, /^DEMO-/);
  assert.ok(fs.existsSync(dbPath));
});

test('preview, checkout and printable invoice agree on mixed GST and a coupon', async function () {
  const items = [{ id: 1, qty: 1 }, { id: 2, qty: 1 }];
  const preview = await request('/api/pricing/preview', 'POST', { items, coupon: 'WELCOME' });
  assert.strictEqual(preview.status, 200);
  assert.strictEqual(preview.body.totals.total, 312.55);
  const placed = await request('/api/orders', 'POST', { items, coupon: 'WELCOME', paymentMode: 'cash' });
  assert.strictEqual(placed.status, 201);
  assert.strictEqual(placed.body.discount, 15);
  assert.strictEqual(placed.body.tax, 27.55);
  assert.strictEqual(placed.body.total, preview.body.totals.total);
  const invoice = await request('/orders/' + placed.body.id + '/invoice');
  assert.strictEqual(invoice.status, 200);
  assert.match(invoice.body, /₹312\.55/);
  assert.match(invoice.body, /5%/);
  assert.match(invoice.body, /12%/);
  assert.match(invoice.body, /Taxable Value<\/td><td class="r">₹285\.00/);
  assert.match(invoice.body, /CGST<\/td><td class="r">₹13\.78/);
  assert.match(invoice.body, /SGST<\/td><td class="r">₹13\.77/);
  const reconciliation = await request('/api/reports/gst-reconciliation');
  assert.strictEqual(reconciliation.body.rows[0].matched, true);
});

test('keeps the billed figures when tax or coupon settings change later', async function () {
  const placed = await request('/api/orders', 'POST', {
    items: [{ id: 1, qty: 1 }], coupon: 'WELCOME'
  });
  assert.strictEqual(placed.status, 201);
  assert.strictEqual(placed.body.total, 99.75);
  const config = require('../config');
  const oldRate = config.tax.hsnSlabs['1006'];
  const oldDiscount = config.coupons.WELCOME.value;
  try {
    config.tax.hsnSlabs['1006'] = 18;
    config.coupons.WELCOME.value = 20;
    const invoice = await request('/orders/' + placed.body.id + '/invoice');
    assert.match(invoice.body, /₹99\.75/);
    assert.match(invoice.body, /₹4\.75/);
    assert.match(invoice.body, /5%/);
    assert.strictEqual((await request('/api/reports/gst-reconciliation')).body.rows[0].matched, true);
  } finally {
    config.tax.hsnSlabs['1006'] = oldRate;
    config.coupons.WELCOME.value = oldDiscount;
  }
});

test('preserves legacy ledger totals and flags an unverifiable line breakdown', async function () {
  const data = fixture();
  data.orders = [{
    id: 1001, date: '01/04/2026', customer: 'Walk-in', status: 'completed',
    coupon: 'WELCOME', items: [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
    subtotal: 100, discount: 5, tax: 4.75, total: 99.75
  }];
  fs.writeFileSync(dbPath, JSON.stringify(data));
  const config = require('../config');
  const oldRate = config.tax.hsnSlabs['1006'];
  try {
    config.tax.hsnSlabs['1006'] = 18;
    const invoice = await request('/orders/1001/invoice');
    assert.match(invoice.body, /₹99\.75/);
    assert.match(invoice.body, /₹4\.75/);
    assert.match(invoice.body, /Review required/);
    assert.strictEqual((await request('/api/reports/gst-reconciliation')).body.rows[0].matched, false);
  } finally {
    config.tax.hsnSlabs['1006'] = oldRate;
  }
});

test('uses the same product rate override in preview and checkout', async function () {
  const data = fixture();
  data.products[0].gstRate = 12;
  fs.writeFileSync(dbPath, JSON.stringify(data));
  const items = [{ id: 1, qty: 1 }];
  const preview = await request('/api/pricing/preview', 'POST', { items });
  const placed = await request('/api/orders', 'POST', { items });
  assert.strictEqual(preview.body.totals.tax, 12);
  assert.strictEqual(placed.body.tax, 12);
  assert.strictEqual(placed.body.total, preview.body.totals.total);
});

test('checks combined quantities and allows selling all sellable stock', async function () {
  const duplicate = await request('/api/orders', 'POST', {
    items: [{ id: 1, qty: 2 }, { id: 1, qty: 1 }]
  });
  assert.strictEqual(duplicate.status, 409);
  const placed = await request('/api/orders', 'POST', { items: [{ id: 1, qty: 2 }] });
  assert.strictEqual(placed.status, 201);
  const products = await request('/api/products');
  assert.strictEqual(products.body[0].stock, 1);
  assert.strictEqual(products.body[0].sellable, 0);
});

test('cancelling a Khata order restores stock and reverses the debit once', async function () {
  const placed = await request('/api/orders', 'POST', {
    items: [{ id: 2, qty: 2 }], paymentMode: 'khata', customerId: 1
  });
  assert.strictEqual(placed.status, 201);
  assert.strictEqual(placed.body.total, 448);
  assert.strictEqual((await request('/api/orders/' + placed.body.id + '/cancel', 'POST', {})).status, 200);
  assert.strictEqual((await request('/api/orders/' + placed.body.id + '/cancel', 'POST', {})).status, 400);
  assert.strictEqual((await request('/api/products')).body[1].stock, 10);
  assert.strictEqual((await request('/api/customers')).body.customers[0].balance, 500);
});

test('records numeric settlements and rejects invalid or excessive payments', async function () {
  const first = await request('/api/customers/1/settle', 'POST', { amount: '100.25', mode: 'upi' });
  assert.strictEqual(first.status, 201);
  const second = await request('/api/customers/1/settle', 'POST', { amount: '50', mode: 'cash' });
  assert.strictEqual(second.body.customer.totalSettled, 150.25);
  assert.strictEqual(second.body.customer.balance, 349.75);
  for (const amount of ['abc', -1, 0, 0.001, 350]) {
    assert.strictEqual((await request('/api/customers/1/settle', 'POST', { amount })).status, 400);
  }
});

test('rejects credit above the limit without changing inventory or the ledger', async function () {
  const result = await request('/api/orders', 'POST', {
    items: [{ id: 3, qty: 2 }], paymentMode: 'khata', customerId: 1
  });
  assert.strictEqual(result.status, 409);
  assert.strictEqual((await request('/api/products')).body[2].stock, 10);
  assert.strictEqual((await request('/api/customers')).body.customers[0].balance, 500);
});

test('validates quantities, payment modes, customers and coupons', async function () {
  for (const body of [
    { items: [] },
    { items: [{ id: 1, qty: 0 }] },
    { items: [{ id: 1, qty: 1.5 }] },
    { items: [{ id: 1, qty: 1 }], paymentMode: 'unknown' },
    { items: [{ id: 1, qty: 1 }], customerId: 999 },
    { items: [{ id: 1, qty: 1 }], coupon: 'DIWALI20' }
  ]) {
    assert.strictEqual((await request('/api/orders', 'POST', body)).status, 400);
  }
});

test('filters and sorts dates across month and year boundaries', async function () {
  const data = fixture();
  data.orders = [
    { id: 1, date: '31/12/2025', status: 'completed' },
    { id: 2, date: '01/01/2026', status: 'completed' },
    { id: 3, date: '10/02/2026', status: 'completed' }
  ];
  fs.writeFileSync(dbPath, JSON.stringify(data));
  const orders = await request('/api/orders?from=2026-01-01&to=2026-02-10');
  assert.deepStrictEqual(orders.body.map(function (order) { return order.id; }), [3, 2]);
  assert.strictEqual((await request('/api/orders?from=2026-02-30')).status, 400);
  assert.strictEqual((await request('/api/orders?from=2026-02-10&to=2026-01-01')).status, 400);
});

test('protects export and rejects cross-origin browser mutations', async function () {
  assert.strictEqual((await request('/api/admin/export?key=test-only-key')).status, 403);
  assert.strictEqual((await request('/api/admin/export', 'GET', undefined, { 'x-admin-key': 'test-only-key' })).status, 200);
  assert.strictEqual((await request('/api/orders', 'POST', { items: [{ id: 1, qty: 1 }] }, {
    origin: 'https://example.invalid'
  })).status, 403);
});

test('escapes customer text in the printable invoice', async function () {
  const placed = await request('/api/orders', 'POST', {
    items: [{ id: 1, qty: 1 }], customer: '<img src=x onerror=alert(1)>'
  });
  const invoice = await request('/orders/' + placed.body.id + '/invoice');
  assert.match(invoice.body, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(invoice.body, /<img src=x/);
});
