'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// Synthetic in-memory fixtures only. These tests never load the file store.
function calculate(order) {
  return {
    checkout: pricing.computeTotals(order.items, order.coupon || ''),
    invoice: invoice.computeInvoiceFigures(order)
  };
}

function checkoutSummary(totals) {
  return {
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    total: totals.total
  };
}

test('CURRENT BEHAVIOUR: #1001 keeps 5% and 12% GST slabs without a coupon', function () {
  const order = {
    id: 1001,
    coupon: '',
    items: [
      { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1, gstRate: 5 },
      { id: 2, sku: 'DRY-001', name: 'Ghee', hsn: '0405', price: 200, qty: 1, gstRate: 12 }
    ]
  };
  const result = calculate(order);

  assert.deepStrictEqual(result.invoice, {
    subtotal: 300,
    discount: 0,
    tax: 29,
    cgst: 14.5,
    sgst: 14.5,
    total: 329,
    rows: [
      { name: 'Rice', sku: 'GRN-001', hsn: '1006', qty: 1, price: 100, gstPercent: 5, line: 100, lineTax: 5 },
      { name: 'Ghee', sku: 'DRY-001', hsn: '0405', qty: 1, price: 200, gstPercent: 12, line: 200, lineTax: 24 }
    ]
  });
  assert.deepStrictEqual(checkoutSummary(result.checkout), {
    subtotal: 300, discount: 0, tax: 29, cgst: 14.5, sgst: 14.5, total: 329
  });
});

test('Invoice applies SAVE10 before GST for #1002', function () {
  const order = {
    id: 1002,
    coupon: 'SAVE10',
    items: [
      { id: 8, sku: 'BEV-001', name: 'Tea', hsn: '0902', price: 1000, qty: 1, gstRate: 18 }
    ]
  };
  const result = calculate(order);

  assert.deepStrictEqual(result.invoice, {
    subtotal: 1000,
    discount: 100,
    tax: 162,
    cgst: 81,
    sgst: 81,
    total: 1062,
    rows: [
      { name: 'Tea', sku: 'BEV-001', hsn: '0902', qty: 1, price: 1000, gstPercent: 18, line: 1000, lineTax: 162 }
    ]
  });
  assert.deepStrictEqual(checkoutSummary(result.checkout), {
    subtotal: 1000, discount: 100, tax: 162, cgst: 81, sgst: 81, total: 1062
  });
});

test('Invoice honors SAVE10 cap before GST for #1004 at ₹2,240', function () {
  const order = {
    id: 1004,
    coupon: 'SAVE10',
    items: [
      { id: 8, sku: 'BEV-001', name: 'Tea', hsn: '0902', price: 1120, qty: 2, gstRate: 18 }
    ]
  };
  const result = calculate(order);

  assert.deepStrictEqual(result.invoice, {
    subtotal: 2240,
    discount: 150,
    tax: 376.2,
    cgst: 188.1,
    sgst: 188.1,
    total: 2466.2,
    rows: [
      { name: 'Tea', sku: 'BEV-001', hsn: '0902', qty: 2, price: 1120, gstPercent: 18, line: 2240, lineTax: 376.2 }
    ]
  });
  assert.deepStrictEqual(checkoutSummary(result.checkout), {
    subtotal: 2240, discount: 150, tax: 376.2, cgst: 188.1, sgst: 188.1, total: 2466.2
  });
});

test('CURRENT BEHAVIOUR: #1008 keeps an 18% no-coupon invoice aligned with checkout', function () {
  const order = {
    id: 1008,
    coupon: '',
    items: [
      { id: 9, sku: 'SYR-001', name: 'Syrup', hsn: '2106', price: 100, qty: 2, gstRate: 18 }
    ]
  };
  const result = calculate(order);

  assert.deepStrictEqual(result.invoice, {
    subtotal: 200,
    discount: 0,
    tax: 36,
    cgst: 18,
    sgst: 18,
    total: 236,
    rows: [
      { name: 'Syrup', sku: 'SYR-001', hsn: '2106', qty: 2, price: 100, gstPercent: 18, line: 200, lineTax: 36 }
    ]
  });
  assert.deepStrictEqual(checkoutSummary(result.checkout), {
    subtotal: 200, discount: 0, tax: 36, cgst: 18, sgst: 18, total: 236
  });
});

test('Invoice matches checkout when SAVE10 cap applies before GST', function () {
  const order = {
    id: 1004,
    coupon: 'SAVE10',
    items: [
      { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 1000, qty: 1 },
      { id: 6, sku: 'DRY-001', name: 'Ghee', hsn: '0405', price: 1240, qty: 1 }
    ]
  };
  const result = calculate(order);
  assert.deepStrictEqual(result.checkout.lines.map(function (line) { return line.gstPercent; }), [5, 12]);
  assert.strictEqual(result.checkout.discount, 150);
  const expectedRows = result.checkout.lines.map(function (line, index) {
    const item = order.items[index];
    return {
      name: item.name,
      sku: item.sku || '-',
      hsn: item.hsn || '-',
      qty: item.qty,
      price: item.price,
      gstPercent: line.gstPercent,
      line: line.gross,
      lineTax: line.tax
    };
  });

  assert.deepStrictEqual(result.invoice, {
    subtotal: result.checkout.subtotal,
    discount: result.checkout.discount,
    tax: result.checkout.tax,
    cgst: result.checkout.cgst,
    sgst: result.checkout.sgst,
    total: result.checkout.total,
    rows: expectedRows
  });
});
