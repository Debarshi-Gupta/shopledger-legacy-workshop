# ShopLedger

Internal wholesale & retail billing, inventory, and khata (credit) ledger for
Corner Shop Kirana & Wholesale, Pune. Node.js/Express with a local JSON store
(`data/db.json`) and a browser UI under `public/`.

## Quick start

```bash
npm install
npm start          # serves http://localhost:3000 (override with PORT)
```

- `server.js` assembles the app; API routes live in `routes/`, business logic in `lib/`.
- GST rates resolve per item via HSN slabs in `config.js` (`lib/tax.js`).
- Printable GST invoice: `/orders/:id/invoice`.

## Testing

```bash
npm test           # runs: node --test test/
```

The suite (30 tests) uses `node:test` + `node:assert` only — no test
dependencies. `test/inventory.test.js` uses in-memory fixtures and never reads
or writes `data/db.json`; the invoice/orders/ledger tests read `data/db.json`
read-only as their fixture.

## Fixed issues

### 1. GST invoice no longer reconciles with the order ledger (7 of 8 orders flagged)

**Symptom:** Audit showed invoices disagreeing with checkout, e.g. #1002
(SAVE10) billed ₹963.90 (₹45.90 GST) but invoiced at ₹1,083.24 (₹183.60 GST);
#1004 ignored the ₹150 coupon cap; #1001/#1007 (5%/12% items) were invoiced at
a flat 18%.

**Cause:** `lib/invoice.js` re-implemented checkout pricing incorrectly — it
fell back to the 18% default instead of per-item HSN slabs, computed percent
coupon discounts on (subtotal + GST) with no `maxDiscount` cap, and taxed the
pre-discount gross.

**Fix:** `computeInvoiceFigures()` now delegates to `pricing.computeTotals()`
(the checkout source of truth) and maps its line breakdown to the invoice row
shape, so invoice figures match the ledger by construction.

### 2. Order History ordering, date-range filters, and Khata settlements

**Symptom:** Order History was not newest-first (#1004 and #1001 appeared
above #1008); date-range filters returned wrong results; recording a ₹500
settlement on Meera Joshi (settled ₹1,200) turned Total Settled into `1200500`
and Balance Due into −₹1,198,067.99.

**Cause:** `lib/orders.js` `list()` sorted and range-filtered `DD/MM/YYYY`
strings lexicographically (`"30/01/2022" > "15/03/2022"`), and
`lib/ledger.js` `recordSettlement()` added the form-supplied amount as a string
(`1200 + "500"` → `"1200500"`).

**Fix:**
- `lib/dates.js` gained `toSortKey()` (chronological `YYYYMMDD` key); `list()`
  now sorts and applies `from`/`to` filters on those keys.
- `lib/ledger.js` coerces and validates the settlement amount before arithmetic
  (`Number(amount)`, rejects `NaN`/`<= 0`) and rounds the updated totals.

### 3. Last sellable unit could not be sold; cancelling an order restored nothing

**Symptom:** A2 Gir Cow Ghee 500ml (1 sellable) rejected Qty 1 with "is out of
stock (1 sellable available)"; Byadgi Chilli Powder (physical 4, reserved 3)
failed the same way. Cancelling Pending Order #1007 set status CANCELLED but
its items never returned to stock.

**Cause:** `lib/inventory.js` `check()` used `qty >= sellable` (off-by-one
boundary), and `release()` looked up products by a non-existent `productId`
field (order items carry `id`) while decrementing `reserved` instead of
undoing `reserve()`'s deduction from physical `stock`.

**Fix:**
- `check()` rejects only `qty > sellable` — the last unit is sellable, and
  `qty ≤ stock − reserved` still guarantees reservations never underflow.
- `release()` finds items by `id` and credits `p.stock` back — the exact
  inverse of `reserve()` — so cancellation returns units exactly once
  (repeat cancels are blocked by `orders.cancel`).

All three fixes are covered by `npm test` (30/30 passing).

## Project layout

```
server.js          Express app assembly, /orders/:id/invoice
routes/            API route handlers (products, orders, customers, reports)
lib/               Domain logic (pricing, tax, inventory, orders, ledger,
                   invoice, reports, coupons, dates, store)
public/            Browser UI (index.html, js/, css/)
data/db.json       Local JSON data store (orders, products, customers)
config.js          Port, shop, tax slabs, inventory, coupon settings
test/              node:test suites (invoice, orders, ledger, inventory)
```
