var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');

var db = require(path.join(__dirname, '..', 'data', 'db.json'));
var invoice = require('../lib/invoice');

// The stored ledger figures (subtotal/discount/tax/total) were produced by
// checkout via lib/pricing.js. The printable GST invoice must reconcile with
// them exactly, otherwise the GST audit flags the order.
function findOrder(id) {
  for (var i = 0; i < db.orders.length; i++) {
    if (db.orders[i].id === id) return db.orders[i];
  }
  throw new Error('Order #' + id + ' not found in data/db.json');
}

test('invoice figures reconcile with the order ledger for every order', function () {
  db.orders.forEach(function (o) {
    var f = invoice.computeInvoiceFigures(o);
    assert.equal(f.subtotal, o.subtotal, '#' + o.id + ' subtotal');
    assert.equal(f.discount, o.discount, '#' + o.id + ' discount');
    assert.equal(f.tax, o.tax, '#' + o.id + ' tax');
    assert.equal(f.total, o.total, '#' + o.id + ' total');
  });
});

test('#1002 (SAVE10) invoice matches the billed checkout figures', function () {
  var f = invoice.computeInvoiceFigures(findOrder(1002));
  assert.equal(f.discount, 102); // 10% of ₹1020 subtotal, not of subtotal+GST
  assert.equal(f.tax, 45.9); // 5% HSN slabs, not flat 18%
  assert.equal(f.total, 963.9); // billed amount
});

test('#1004 (SAVE10) invoice honours the ₹150 discount cap', function () {
  var f = invoice.computeInvoiceFigures(findOrder(1004));
  assert.equal(f.discount, 150); // 10% of ₹2240 = ₹224, capped at ₹150
  assert.equal(f.tax, 104.5); // 5% HSN slab on post-discount value
  assert.equal(f.total, 2194.5);
});

test('#1001 uses per-item GST slabs (18%/5%), not the 18% default', function () {
  var f = invoice.computeInvoiceFigures(findOrder(1001));
  assert.equal(f.tax, 66.9); // 280*18% + 330*5%
  assert.equal(f.rows[0].gstPercent, 18);
  assert.equal(f.rows[1].gstPercent, 5);
});

test('#1007 uses per-item GST slabs (12%/5%), not the 18% default', function () {
  var f = invoice.computeInvoiceFigures(findOrder(1007));
  assert.equal(f.tax, 127); // 900*12% + 380*5%
  assert.equal(f.rows[0].gstPercent, 12);
  assert.equal(f.rows[1].gstPercent, 5);
});

test('#1008 (no coupon, all 18%) keeps matching', function () {
  var f = invoice.computeInvoiceFigures(findOrder(1008));
  assert.equal(f.tax, 90);
  assert.equal(f.total, 590);
});

test('rendered invoice for #1002 shows the billed total', function () {
  var html = invoice.render(findOrder(1002));
  assert.ok(html.indexOf('₹963.90') !== -1, 'invoice must show billed total ₹963.90');
  assert.ok(html.indexOf('₹1,083.24') === -1 && html.indexOf('1083.24') === -1,
    'invoice must not show the broken total ₹1083.24');
});
