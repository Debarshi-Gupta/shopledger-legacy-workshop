// Characterization + specification tests for the ticket:
// "Cannot sell the last sellable unit in stock, and cancelling an order never
// restores stock."
//
// Scope rules honoured here:
//  - node:test + node:assert only, no new dependencies
//  - in-memory fixtures only: this file never reads or writes data/db.json,
//    and lib/store.js is never called
//  - line items are shaped exactly as routes/orders.js stores them on an
//    order: { id, sku, name, hsn, price, qty }
//
// Tests prefixed "CURRENT BEHAVIOUR:" pin what the code does TODAY,
// including behaviour that looks wrong.
var test = require('node:test');
var assert = require('node:assert/strict');

var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

// Mirrors the line-item shape built in POST /api/orders (routes/orders.js)
function lineItem(p, qty) {
  return { id: p.id, sku: p.sku, name: p.name, hsn: p.hsn, price: p.price, qty: qty };
}

// Fresh in-memory db: products mirror the real stock/reserved figures from the
// ticket (DRY-001 sellable 1; SPC-001 physical 4, reserved 3; OIL-001 has a
// wholesale hold), plus one zero-stock product for the qty-0 case.
function fixture() {
  var products = [
    { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, stock: 22, reserved: 4, reorderLevel: 12 },
    { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', hsn: '0405', price: 450, stock: 1, reserved: 0, reorderLevel: 5 },
    { id: 10, sku: 'GRN-004', name: 'Organic Kolhapuri Jaggery 1kg', hsn: '1701', price: 85, stock: 0, reserved: 0, reorderLevel: 15 },
    { id: 11, sku: 'SPC-001', name: 'Byadgi Kashmiri Chilli Powder 500g', hsn: '0904', price: 220, stock: 4, reserved: 3, reorderLevel: 10 }
  ];
  return {
    products: products,
    customers: [
      { id: 4, name: 'Suresh Deshmukh', creditLimit: 15000, openingBalance: 1200, totalBilled: 1407, totalSettled: 0, balance: 2607 }
    ],
    orders: [
      {
        id: 1007,
        date: '04/03/2022',
        customer: 'Suresh Deshmukh',
        customerId: 4,
        paymentMode: 'khata',
        status: 'pending',
        items: [lineItem(products[1], 1), lineItem(products[0], 2)],
        coupon: '',
        subtotal: 830,
        discount: 0,
        tax: 77.85,
        total: 907.85
      }
    ],
    nextOrderId: 1008,
    nextSettlementId: 501
  };
}

function prod(db, sku) {
  for (var i = 0; i < db.products.length; i++) {
    if (db.products[i].sku === sku) return db.products[i];
  }
  throw new Error('fixture product ' + sku + ' missing');
}

function snap(db, sku) {
  var p = prod(db, sku);
  return { stock: p.stock, reserved: p.reserved };
}

// ---------------------------------------------------------------------------
// (a) inventory.check
// ---------------------------------------------------------------------------

test('CURRENT BEHAVIOUR: check() accepts qty 1 when only 1 unit is sellable (DRY-001)', function () {
  var db = fixture();
  var ghee = prod(db, 'DRY-001');
  assert.equal(inventory.getSellableStock(ghee), 1);
  assert.deepEqual(inventory.check(db.products, [lineItem(ghee, 1)]), { ok: true });
});

test('CURRENT BEHAVIOUR: check() rejects qty 2 when only 1 is sellable and names the count', function () {
  var db = fixture();
  var ghee = prod(db, 'DRY-001');
  var r = inventory.check(db.products, [lineItem(ghee, 2)]);
  assert.equal(r.ok, false);
  assert.equal(r.msg, 'A2 Gir Cow Ghee 500ml is out of stock (1 sellable available)');
});

test('CURRENT BEHAVIOUR: check() accepts a qty-0 line even when the product has no stock', function () {
  var db = fixture();
  var jaggery = prod(db, 'GRN-004');
  assert.equal(inventory.getSellableStock(jaggery), 0);
  // A zero-quantity line for a zero-stock product validates: nonsense input
  // sails through because check() only rejects qty > sellable.
  assert.deepEqual(inventory.check(db.products, [lineItem(jaggery, 0)]), { ok: true });
});

test('CURRENT BEHAVIOUR: check() sells the last of (stock 4, reserved 3) but not one more', function () {
  var db = fixture();
  var chilli = prod(db, 'SPC-001');
  assert.equal(chilli.stock, 4);
  assert.equal(chilli.reserved, 3);
  assert.equal(inventory.getSellableStock(chilli), 1);
  assert.deepEqual(inventory.check(db.products, [lineItem(chilli, 1)]), { ok: true });

  var r = inventory.check(db.products, [lineItem(chilli, 2)]);
  assert.equal(r.ok, false);
  assert.equal(r.msg, 'Byadgi Kashmiri Chilli Powder 500g is out of stock (1 sellable available)');
});

// ---------------------------------------------------------------------------
// (b) inventory.reserve then orders.cancel on a pending order
//     (stock/reserved recorded before the order, after reserve, after cancel)
// ---------------------------------------------------------------------------

test('CURRENT BEHAVIOUR: reserve() deducts physical stock only; cancel() restores it exactly once and leaves reserved untouched', function () {
  var db = fixture();
  var order = db.orders[0];
  assert.equal(order.status, 'pending');

  var before = { ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') };
  assert.deepEqual(before, {
    ghee: { stock: 1, reserved: 0 },
    oil: { stock: 22, reserved: 4 }
  });

  inventory.reserve(db.products, order.items);

  var afterReserve = { ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') };
  assert.deepEqual(afterReserve, {
    ghee: { stock: 0, reserved: 0 }, // physical 1 - 1, hold untouched
    oil: { stock: 20, reserved: 4 } // physical 22 - 2, hold untouched
  });

  var r = orders.cancel(db, 1007, 'characterization');
  assert.equal(r.ok, true);
  assert.equal(r.order.status, 'cancelled');

  var afterCancel = { ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') };
  assert.deepEqual(afterCancel, before);
});

test('CURRENT BEHAVIOUR: a second cancel of the same order fails and does not restore stock again', function () {
  var db = fixture();
  var order = db.orders[0];
  inventory.reserve(db.products, order.items);

  assert.equal(orders.cancel(db, 1007, 'first').ok, true);
  var afterFirst = { ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') };

  var second = orders.cancel(db, 1007, 'second');
  assert.equal(second.ok, false);
  assert.equal(second.error, 'Order #1007 is already cancelled');
  assert.deepEqual({ ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') }, afterFirst);
});

test('CURRENT BEHAVIOUR: reserve() does not clamp - bypassing check() can drive stock negative', function () {
  var db = fixture();
  var order = {
    id: 2001,
    date: '05/03/2022',
    customer: 'Walk-in',
    customerId: null,
    paymentMode: 'cash',
    status: 'pending',
    items: [lineItem(prod(db, 'DRY-001'), 2)],
    coupon: '',
    subtotal: 900,
    discount: 0,
    tax: 0,
    total: 900
  };
  db.orders.push(order);

  // No check() here: stock 1 - 2 goes to -1 (reserve() blindly subtracts)
  inventory.reserve(db.products, order.items);
  assert.deepEqual(snap(db, 'DRY-001'), { stock: -1, reserved: 0 });

  // cancel() still undoes the reservation exactly
  assert.equal(orders.cancel(db, 2001, 'quirk').ok, true);
  assert.deepEqual(snap(db, 'DRY-001'), { stock: 1, reserved: 0 });
});

test('CURRENT BEHAVIOUR: cancel() records status, cancelledAt and cancelReason', function () {
  var db = fixture();
  var r = orders.cancel(db, 1007, 'stocktake discrepancy');
  assert.equal(r.ok, true);
  assert.equal(r.order.status, 'cancelled');
  assert.equal(r.order.cancelReason, 'stocktake discrepancy');
  assert.match(r.order.cancelledAt, /^\d{2}\/\d{2}\/\d{4}$/);
});

test('CURRENT BEHAVIOUR: cancelling an unknown order id fails without touching stock', function () {
  var db = fixture();
  var before = snap(db, 'DRY-001');
  var r = orders.cancel(db, 9999, 'nope');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'Order not found');
  assert.deepEqual(snap(db, 'DRY-001'), before);
});

// ---------------------------------------------------------------------------
// Specification: correct behaviour demanded by the ticket
// ---------------------------------------------------------------------------

test('correct behaviour: a customer can buy exactly the remaining sellable quantity, never more', function () {
  var db = fixture();
  var ghee = prod(db, 'DRY-001'); // sellable 1
  var chilli = prod(db, 'SPC-001'); // sellable 1 (physical 4 - reserved 3)
  var oil = prod(db, 'OIL-001'); // sellable 18 (22 - 4)

  // exactly the remaining quantity is allowed
  assert.equal(inventory.check(db.products, [lineItem(ghee, 1)]).ok, true);
  assert.equal(inventory.check(db.products, [lineItem(chilli, 1)]).ok, true);
  assert.equal(inventory.check(db.products, [lineItem(oil, 18)]).ok, true);

  // one more than sellable is never allowed
  assert.equal(inventory.check(db.products, [lineItem(ghee, 2)]).ok, false);
  assert.equal(inventory.check(db.products, [lineItem(chilli, 2)]).ok, false);
  assert.equal(inventory.check(db.products, [lineItem(oil, 19)]).ok, false);

  // after buying the last unit there is nothing left to sell
  inventory.reserve(db.products, [lineItem(ghee, 1)]);
  assert.equal(inventory.getSellableStock(ghee), 0);
  assert.equal(inventory.check(db.products, [lineItem(ghee, 1)]).ok, false);
});

test('correct behaviour: cancelling an order returns its items to stock exactly once', function () {
  var db = fixture();
  var order = db.orders[0];
  var before = { ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') };

  inventory.reserve(db.products, order.items);

  assert.equal(orders.cancel(db, 1007, 'spec').ok, true);
  assert.deepEqual({ ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') }, before);

  // exactly once: a repeat cancel must not credit stock a second time
  assert.equal(orders.cancel(db, 1007, 'spec again').ok, false);
  assert.deepEqual({ ghee: snap(db, 'DRY-001'), oil: snap(db, 'OIL-001') }, before);
});

test('correct behaviour: units returned by a cancellation become sellable again', function () {
  var db = fixture();
  var order = db.orders[0];
  inventory.reserve(db.products, order.items);
  assert.equal(inventory.getSellableStock(prod(db, 'DRY-001')), 0);

  assert.equal(orders.cancel(db, 1007, 'spec').ok, true);
  assert.equal(inventory.getSellableStock(prod(db, 'DRY-001')), 1);
  assert.equal(inventory.check(db.products, [lineItem(prod(db, 'DRY-001'), 1)]).ok, true);
});
