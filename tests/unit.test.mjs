/* 單元測試：金額、運費、庫存、訂單檢查。執行：node --test tests/unit.test.mjs */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logic.js';

const site = { freeShippingThreshold: 1000, shippingFees: { 711: 60, family: 70 } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('金額：有千分位，而且不會斷行', () => {
  assert.equal(L.money(1280), 'NT$\u00a01,280');
  assert.equal(L.money(undefined), 'NT$\u00a00');
});
test('文字過濾網頁語法', () => {
  assert.equal(L.esc('<img src=x onerror="a(\'1\')">&'), '&lt;img src=x onerror=&quot;a(&#39;1&#39;)&quot;&gt;&amp;');
  assert.equal(L.esc(null), '');
});
test('運費：門檻前後與未選取貨方式', () => {
  assert.equal(L.shippingFeeOf(site, 999, '711'), 60);
  assert.equal(L.shippingFeeOf(site, 999, 'family'), 70);
  assert.equal(L.shippingFeeOf(site, 1000, '711'), 0);
  assert.equal(L.shippingFeeOf(site, 100, ''), 0);
});
test('月份用台灣時間計算', () => {
  assert.equal(L.twMonth('2026-12-31T15:59:59Z'), '2026-12');
  assert.equal(L.twMonth('2026-12-31T16:00:00Z'), '2027-01');
  assert.equal(L.twMonth(undefined), '');
  assert.equal(L.twMonthStart('2026-12-31T16:00:00Z').toISOString(), '2026-12-31T16:00:00.000Z');
  assert.equal(L.twMonthStart('2026-12-31T15:59:59Z').toISOString(), '2026-11-30T16:00:00.000Z');
});
test('同商品不同款式合併計算數量', () => {
  assert.deepEqual(L.qtyByProduct([{ id: 'a', qty: 2 }, { id: 'b', qty: 1 }, { id: 'a', qty: 3 }]), { a: 5, b: 1 });
});

const order = { items: [{ id: 'a', qty: 2 }, { id: 'a', qty: 1 }, { id: 'free', qty: 9 }] };
test('確認收款：扣庫存，不限數量的商品不動', () => {
  const r = L.stockPlan(order, -1, (id) => ({ a: 5 })[id]);
  assert.deepEqual(r, { changes: { a: 2 }, short: [], patch: { stockDeducted: true, stockTaken: { a: 3 } } });
});
test('庫存不足：扣到 0 並提醒，取消時只補回實際扣掉的數量', () => {
  const r = L.stockPlan(order, -1, (id) => ({ a: 1 })[id]);
  assert.deepEqual([r.changes, r.short, r.patch.stockTaken], [{ a: 0 }, ['a'], { a: 1 }]);
  assert.deepEqual(L.stockPlan({ ...order, ...r.patch }, 1, () => 0).changes, { a: 1 });
});
test('重複扣或重複補都不會動到庫存', () => {
  assert.deepEqual(L.stockPlan({ ...order, stockDeducted: true }, -1, () => 5).changes, {});
  assert.deepEqual(L.stockPlan(order, 1, () => 5).changes, {});
});

const products = [{ id: 'a', name: '手鍊', price: 500, stock: 3 }, { id: 'off', name: '下架', price: 9, active: false }];
test('購物車：用最新價格，下架和刪除的商品不列入', () => {
  const l = L.cartLines([{ id: 'a', option: '金', qty: 2 }, { id: 'off', qty: 1 }, { id: 'gone', qty: 1 }], products);
  assert.deepEqual(l.map((x) => [x.id, x.price, x.sum]), [['a', 500, 1000]]);
});
test('送出前檢查：種類上限與庫存', () => {
  const line = (id, qty, stock) => ({ id, qty, p: { name: id, stock } });
  assert.equal(L.linesError(Array.from({ length: L.MAX_ITEMS }, (_, i) => line('p' + i, 1, 1))), '');
  assert.match(L.linesError(Array.from({ length: L.MAX_ITEMS + 1 }, (_, i) => line('p' + i, 1, 1))), /最多 6 種/);
  assert.match(L.linesError([line('a', 2, 3), line('a', 2, 3)]), /庫存不足/);
  assert.equal(L.linesError([line('a', 99, null)]), '');
});
test('結帳表單：每個欄位沒填都會擋下', () => {
  const v = { name: '王', phone: '0912-345-678', email: 'a@b.co', storeName: '信義', agree: 'on' }, st = { ship: '711', pay: 'bank' };
  assert.equal(L.checkoutError(v, st), '');
  const bad = [[{ name: ' ' }, /姓名/], [{ phone: '0212345678' }, /手機/], [{ email: 'a@b' }, /Email/], [{ storeName: '' }, /門市/], [{ agree: undefined }, /勾選/]];
  for (const [o, re] of bad) assert.match(L.checkoutError({ ...v, ...o }, st), re);
  assert.match(L.checkoutError(v, { ...st, ship: '' }), /取貨方式/);
  assert.match(L.checkoutError(v, { ...st, pay: '' }), /付款方式/);
});
test('後台金額檢查', () => {
  const o = { items: [{ id: 'a', name: '手鍊', price: 500, qty: 1 }], subtotal: 500, shippingFee: 60, total: 560, shipping: { method: '711' } };
  assert.deepEqual(L.orderIssues(o, products, site), []);
  assert.match(L.orderIssues({ ...o, items: [{ ...o.items[0], price: 1 }] }, products, site).join(), /單價.*小計應為/);
  assert.match(L.orderIssues({ ...o, shippingFee: 0, total: 500 }, products, site).join(), /運費應為/);
  assert.match(L.orderIssues({ ...o, total: 1 }, products, site).join(), /總額/);
  assert.match(L.orderIssues({ ...o, payReport: { amount: 1 } }, products, site).join(), /回報金額/);
  assert.match(L.orderIssues(o, [], site).join(), /已不存在/);
});
test('App 內建瀏覽器不顯示 Google 登入', () => {
  for (const ua of ['Mozilla/5.0 (iPhone) AppleWebKit/605 Safari Line/14.1.0', 'Mozilla/5.0 (iPhone) Instagram 300.0', 'Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/400]', 'Mozilla/5.0 (Linux; Android 14; Pixel; wv) Chrome/120']) assert.ok(L.inAppBrowser(ua), ua);
  for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile/15E148 Safari/604.1', 'Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/120 Mobile Safari/537.36', 'Mozilla/5.0 (Macintosh) Chrome/140 Safari/537.36 Edg/140']) assert.ok(!L.inAppBrowser(ua), ua);
});
test('兩邊要一致的設定', () => {
  assert.match(read('firestore.rules'), new RegExp(`n >= 1 && n <= ${L.MAX_ITEMS} &&`));
  const ver = JSON.parse(read('package.json')).dependencies.firebase;
  assert.ok(read('js/db-firebase.js').includes(`const FB_VER = '${ver}'`), 'FB_VER 和 package.json 的版本不同');
});
