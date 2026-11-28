const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function orderFromLedger(items, coupon) {
  const totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 9001,
    date: '01/01/2026',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('CURRENT BEHAVIOUR: ledger pricing applies each item HSN GST slab', function () {
  const items = [
    { id: 1, name: 'Rice', sku: 'R', hsn: '1006', price: 640, qty: 1 },
    { id: 8, name: 'Tea', sku: 'T', hsn: '0902', price: 140, qty: 2 }
  ];

  const totals = pricing.computeTotals(items, '');

  assert.equal(totals.subtotal, 920);
  assert.equal(totals.tax, 82.4);
  assert.equal(totals.cgst, 41.2);
  assert.equal(totals.sgst, 41.2);
  assert.equal(totals.total, 1002.4);
  assert.deepEqual(totals.lines.map(function (line) {
    return { hsn: line.hsn, gstPercent: line.gstPercent, tax: line.tax };
  }), [
    { hsn: '1006', gstPercent: 5, tax: 32 },
    { hsn: '0902', gstPercent: 18, tax: 50.4 }
  ]);
});

test('invoice figures match the billed HSN GST rates', function () {
  const order = orderFromLedger([
    { id: 1, name: 'Rice', sku: 'R', hsn: '1006', price: 640, qty: 1 },
    { id: 8, name: 'Tea', sku: 'T', hsn: '0902', price: 140, qty: 2 }
  ]);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.tax, 82.4);
  assert.equal(figures.cgst, 41.2);
  assert.equal(figures.sgst, 41.2);
  assert.equal(figures.total, 1002.4);
  assert.deepEqual(figures.rows.map(function (row) {
    return { hsn: row.hsn, gstPercent: row.gstPercent, lineTax: row.lineTax };
  }), [
    { hsn: '1006', gstPercent: 5, lineTax: 32 },
    { hsn: '0902', gstPercent: 18, lineTax: 50.4 }
  ]);
});

test('invoice percentage coupon matches the billed discount and total', function () {
  const order = orderFromLedger([
    { id: 8, name: 'Tea', sku: 'T', hsn: '0902', price: 2000, qty: 1 }
  ], 'SAVE10');
  const ledger = pricing.computeTotals(order.items, order.coupon);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(ledger.discount, 150);
  assert.equal(ledger.total, 2183);
  assert.equal(figures.discount, 150);
  assert.equal(figures.total, 2183);
});

test('GST reconciliation matches the billed invoice figures', function () {
  const order = orderFromLedger([
    { id: 1, name: 'Rice', sku: 'R', hsn: '1006', price: 640, qty: 1 },
    { id: 8, name: 'Tea', sku: 'T', hsn: '0902', price: 140, qty: 2 }
  ]);
  const reconciliation = reports.getGstReconciliation({ orders: [order] });

  assert.equal(reconciliation.totalChecked, 1);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.totalDelta, 0);
  assert.deepEqual(reconciliation.rows[0], {
    orderId: 9001,
    date: '01/01/2026',
    customer: 'In-memory customer',
    coupon: '',
    ledgerSubtotal: 920,
    ledgerDiscount: 0,
    ledgerTax: 82.4,
    ledgerTotal: 1002.4,
    invoiceDiscount: 0,
    invoiceTax: 82.4,
    invoiceTotal: 1002.4,
    delta: 0,
    matched: true
  });
});
