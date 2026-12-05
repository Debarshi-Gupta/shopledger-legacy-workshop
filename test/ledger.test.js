var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');

var db = require(path.join(__dirname, '..', 'data', 'db.json'));
var ledger = require('../lib/ledger');

// Deep copy so settlements recorded here never touch the shared db object
function freshDb() {
  return JSON.parse(JSON.stringify(db));
}

test('settlement with a string amount does not concatenate into totalSettled', function () {
  // The settle form posts the input value as a JSON string ("500"), not a number
  var d = freshDb();
  var result = ledger.recordSettlement(d, 1, '500', 'upi', 'test');

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700); // 1200 + 500, not "1200500"
  assert.equal(typeof result.customer.totalSettled, 'number');
  assert.equal(result.customer.balance, 732.01); // 1232.01 - 500
  assert.equal(result.settlement.amount, 500);
});

test('settlement with a numeric amount updates the ledger', function () {
  var d = freshDb();
  var result = ledger.recordSettlement(d, 1, 500, 'upi', 'test');

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
});

test('listCustomers reflects the settlement as numbers', function () {
  var d = freshDb();
  ledger.recordSettlement(d, 1, '500', 'upi', 'test');

  var meera = ledger.listCustomers(d).filter(function (c) { return c.id === 1; })[0];
  assert.equal(meera.totalSettled, 1700);
  assert.equal(meera.balance, 732.01);
  assert.equal(typeof meera.totalSettled, 'number');
});

test('non-numeric settlement amounts are rejected and change nothing', function () {
  var d = freshDb();
  var result = ledger.recordSettlement(d, 1, 'abc', 'upi', 'test');

  assert.equal(result.ok, false);
  assert.equal(d.customers[0].totalSettled, 1200);
  assert.equal(d.customers[0].balance, 1232.01);

  var zero = ledger.recordSettlement(d, 1, 0, 'upi', 'test');
  assert.equal(zero.ok, false);
  assert.equal(d.customers[0].totalSettled, 1200);
});

test('repeated settlements accumulate correctly', function () {
  var d = freshDb();
  ledger.recordSettlement(d, 1, '500', 'upi', 'first');
  ledger.recordSettlement(d, 1, '232.01', 'cash', 'second');

  var meera = ledger.listCustomers(d).filter(function (c) { return c.id === 1; })[0];
  assert.equal(meera.totalSettled, 1932.01);
  assert.equal(meera.balance, 500);
});
