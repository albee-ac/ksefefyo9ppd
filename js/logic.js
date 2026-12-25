/* 不碰畫面也不碰資料庫的計算：金額、運費、庫存、訂單檢查。
   單元測試在 tests/unit.test.mjs，改這裡之後要重跑 */

export const PWD_MIN = 8;     // 會員密碼最短長度，要和 Firebase → Authentication → 設定 → 密碼政策一致
export const MAX_ITEMS = 6;   // 一筆訂單最多幾種商品，要和 firestore.rules 的 itemsOk 一致

export const STATE_CHANGED = '訂單狀態已經變更，請重新開啟訂單再操作';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => 'NT$\u00a0' + Number(n || 0).toLocaleString('en-US');   // \u00a0：不斷行的空格，金額不會被拆成兩行

/* 台灣時區（UTC+8）的年月，例如 2026-12 */
export const twMonth = (t) => { const d = new Date(new Date(t ?? NaN).getTime() + 8 * 36e5); return isNaN(d) ? '' : d.toISOString().slice(0, 7); };

/* 後台一開始只讀「還沒結束的訂單」和「本月的訂單」，其餘按按鈕再分批讀取 */
export const OPEN_STATUS = ['pending', 'reported', 'paid', 'shipped'];
export const OLDER_PAGE = 50;
export const twMonthStart = (t) => new Date(twMonth(t) + '-01T00:00:00+08:00');

export function shippingFeeOf(site, subtotal, method) {
  if (!method) return 0;
  return subtotal >= Number(site.freeShippingThreshold) ? 0 : Number(site.shippingFees[method] ?? 0);
}

/* 同一商品的不同款式共用庫存，合併計算數量：{ 商品 ID: 總數量 } */
export function qtyByProduct(items) {
  const m = {};
  for (const i of items) m[i.id] = (m[i.id] || 0) + Number(i.qty);
  return m;
}
/* 計算確認收款（扣庫存）或取消（補回）後的庫存。
   扣除時記下實際扣掉的數量（stockTaken），取消時只補回這個數量 */
export function stockPlan(o, sign, stockOf) {
  const changes = {}, short = [];
  const patch = { stockDeducted: sign < 0, stockTaken: {} };
  if (sign < 0 ? o.stockDeducted : !o.stockDeducted) return { changes, short, patch: {} };
  const want = qtyByProduct(o.items);
  for (const id of Object.keys(want)) {
    const stock = stockOf(id);
    if (typeof stock !== 'number') continue;      // 不限數量或商品已刪除
    const n = sign < 0 ? Math.min(want[id], Math.max(0, stock)) : (o.stockTaken ? o.stockTaken[id] || 0 : want[id]);
    if (sign < 0) { patch.stockTaken[id] = n; if (n < want[id]) short.push(id); }
    if (n) changes[id] = stock + sign * n;
  }
  return { changes, short, patch };
}

/* 用最新商品資料計算購物車內容；已下架或刪除的商品不列入 */
export const cartLines = (items, products) => items.map((i) => {
  const p = products.find((x) => x.id === i.id);
  return p && p.active !== false ? { ...i, p, price: Number(p.price), sum: Number(p.price) * i.qty } : null;
}).filter(Boolean);

/* 結帳表單的錯誤訊息；沒有錯誤就回傳空字串。st：{ ship, pay } */
export const checkoutError = (v, st) => (!v.name.trim() ? '請填寫姓名'
  : !/^09\d{8}$/.test(v.phone.replace(/\D/g, '')) ? '請填寫正確的手機號碼（09 開頭 10 碼）'
  : !/^\S+@\S+\.\S+$/.test(v.email) ? '請填寫正確的 Email'
  : !st.ship ? '請選擇取貨方式' : !v.storeName.trim() ? '請填寫取貨門市'
  : !st.pay ? '請選擇付款方式' : !v.agree ? '請勾選同意購物說明與隱私權政策' : '');

/* 送出前用最新的庫存再檢查一次；沒有問題就回傳空字串 */
export function linesError(lines) {
  if (lines.length > MAX_ITEMS) return `一筆訂單最多 ${MAX_ITEMS} 種商品，請分開下單`;
  const need = qtyByProduct(lines);
  const bad = lines.find((l) => typeof l.p.stock === 'number' && need[l.id] > l.p.stock);
  return bad ? `「${bad.p.name}」庫存不足` : '';
}

/* 後台：以目前商品價格重算，抓出被竄改或價格已變動的訂單 */
export function orderIssues(o, products, site) {
  const issues = [];
  let sub = 0;
  for (const i of o.items) {
    const p = products.find((x) => x.id === i.id);
    if (!p) issues.push(`「${i.name}」商品已不存在`);
    else if (Number(p.price) !== Number(i.price)) issues.push(`「${i.name}」單價 ${money(i.price)}，目前售價 ${money(p.price)}`);
    if (!(i.qty > 0)) issues.push(`「${i.name}」數量異常`);
    sub += Number(i.price) * Number(i.qty);
  }
  if (sub !== o.subtotal) issues.push(`小計應為 ${money(sub)}，訂單記載 ${money(o.subtotal)}`);
  const fee = shippingFeeOf(site, o.subtotal, o.shipping.method);
  if (fee !== o.shippingFee) issues.push(`運費應為 ${money(fee)}，訂單記載 ${money(o.shippingFee)}`);
  if (o.subtotal + o.shippingFee !== o.total) issues.push('總額與小計＋運費不符');
  if (o.payReport && o.payReport.amount && o.payReport.amount !== o.total) issues.push(`顧客回報金額 ${money(o.payReport.amount)} 與應付 ${money(o.total)} 不同`);
  return issues;
}

/* LINE、IG、FB 等 App 內建的瀏覽器：Google 不允許在裡面登入 */
export const inAppBrowser = (ua) => /\bLine\/|Instagram|FBAN|FBAV|FB_IAB|\bwv\)/i.test(ua);
