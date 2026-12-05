var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('path');

var db = require(path.join(__dirname, '..', 'data', 'db.json'));
var orders = require('../lib/orders');

function ids(list) {
  return list.map(function (o) { return o.id; });
}

test('order history is newest first (chronological, not lexicographic DD/MM/YYYY)', function () {
  var list = orders.list(db, {});
  // 28/12/2021 < 05/01/2022 < 14/01/2022 < 30/01/2022 < 02/02/2022 < 18/02/2022 < 04/03/2022 < 15/03/2022
  assert.deepEqual(ids(list), [1008, 1007, 1006, 1005, 1004, 1003, 1002, 1001]);
  // The specific audit complaint
  assert.ok(ids(list).indexOf(1008) < ids(list).indexOf(1004), '#1008 must come before #1004');
  assert.ok(ids(list).indexOf(1008) < ids(list).indexOf(1001), '#1008 must come before #1001');
});

test('sorting is chronological when the day is lexicographically larger than the month', function () {
  var fake = {
    orders: [
      { id: 1, date: '02/04/2022' },
      { id: 2, date: '01/04/2022' },
      { id: 3, date: '15/03/2022' }
    ]
  };
  assert.deepEqual(ids(orders.list(fake, {})), [1, 2, 3]);
});

test('date-range filter from/to returns only in-range orders', function () {
  var list = orders.list(db, { from: '01/01/2022', to: '31/12/2022' });
  assert.deepEqual(ids(list), [1008, 1007, 1006, 1005, 1004, 1003, 1002]);
  assert.ok(ids(list).indexOf(1001) === -1, '#1001 (28/12/2021) must be excluded');
});

test('date-range filter "to" keeps orders from earlier months out', function () {
  var list = orders.list(db, { to: '31/12/2021' });
  assert.deepEqual(ids(list), [1001]);
});

test('date-range filter "from" includes later dates in other months', function () {
  var list = orders.list(db, { from: '28/12/2021' });
  assert.deepEqual(ids(list), [1008, 1007, 1006, 1005, 1004, 1003, 1002, 1001]);
});

test('date-range filter accepts YYYY-MM-DD input from the date picker', function () {
  var list = orders.list(db, { from: '2022-03-01', to: '2022-03-31' });
  assert.deepEqual(ids(list), [1008, 1007]);
});
