/* 前台與後台共用的工具、狀態、路由 */
import { CONFIG } from './config.js';
import { dbReady, DEMO, PWD_MIN } from './db.js';

/* 防點擊劫持：被其他網頁用框架嵌入時清空畫面並停止執行 */
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error('不允許嵌入其他網頁'); }

/* ================================================================
   共用工具
   ================================================================ */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => 'NT$\u00a0' + Number(n || 0).toLocaleString('en-US');   // \u00a0：不斷行的空格，金額不會被拆成兩行
export const SHIP = { '711': '7-11 超商取貨', family: '全家超商取貨' };
export const PAY = { bank: '銀行匯款', linepay: 'LINE Pay' };
export const STATUS = { pending: '待付款', reported: '已通知付款', paid: '已確認收款', shipped: '已出貨', done: '已完成', cancelled: '已取消' };
export const fmtDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* 只接受 https 網址或站內 images/ 路徑，其他一律回傳空字串 */
export function safeUrl(u) {
  const s = String(u || '').trim();
  if (DEMO && /^data:image\//i.test(s)) return s;      // 示範模式的圖片存在瀏覽器裡
  try {
    const local = /^(\.?\/)?images\//i.test(s);
    const x = local ? new URL(s.replace(/^\.?\//, ''), document.baseURI) : new URL(s);
    if (local ? !x.href.startsWith(new URL('images/', document.baseURI).href) : x.protocol !== 'https:') return '';
    return x.href.replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16));   // 也會放進 CSS url('')
  } catch { return ''; }
}

let toastTimer;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
export function openModal(html) {
  $('#modalCard').innerHTML = '<button class="modal-close" aria-label="關閉">×</button>' + html;
  $('#modal').hidden = false; document.body.style.overflow = 'hidden';
  $('#modalCard .modal-close').onclick = closeModal;
}
export function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

export function authError(e) {
  const shortPwd = `密碼至少需要 ${PWD_MIN} 個字元`;
  const m = {
    'auth/invalid-credential': '帳號或密碼錯誤', 'auth/wrong-password': '帳號或密碼錯誤', 'auth/user-not-found': '帳號或密碼錯誤',
    'auth/email-already-in-use': '這個 Email 已經註冊過了', 'auth/weak-password': shortPwd, 'auth/password-does-not-meet-requirements': shortPwd,
    'auth/invalid-email': 'Email 格式不正確', 'auth/too-many-requests': '嘗試次數太多，請稍後再試',
    'permission-denied': '權限不足或資料驗證失敗',
  };
  return m[e && e.code] || (e && e.message) || '發生錯誤，請稍後再試';
}

/* ================================================================
   狀態
   ================================================================ */
export const S = { db: null, user: null, products: [], productsReady: false, productsAll: false, productsError: null, site: structuredClone(CONFIG.site) };

export function shippingFee(subtotal, method) {
  if (!method) return 0;
  return subtotal >= Number(S.site.freeShippingThreshold) ? 0 : Number(S.site.shippingFees[method] ?? 0);
}

function mergeSite(remote) {
  const base = structuredClone(CONFIG.site);
  if (!remote) return base;
  return { ...base, ...remote, shippingFees: { ...base.shippingFees, ...remote.shippingFees },
    bank: { ...base.bank, ...remote.bank }, linePay: { ...base.linePay, ...remote.linePay } };
}
let siteLoad = null;
export function reloadSite() {
  siteLoad = S.db.getSite().then((remote) => { S.site = mergeSite(remote); })
    .finally(() => { const a = $('#announce'); if (a) { a.textContent = S.site.announcement || ''; a.style.visibility = ''; } });
  return siteLoad;
}
/* 等商店設定載入，避免先顯示預設運費。必要頁面失敗時再試一次，其他頁面改用預設值 */
const whenSite = (must) => siteLoad.catch(() => { if (must) return reloadSite(); });

/* ================================================================
   路由
   ================================================================ */
export const app = $('#app');
const routes = Object.create(null);
export function route(name, fn) { routes[name] = fn; }
export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

export const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };   // 網址格式錯誤時照原文處理
let router = { needSite: () => false, before() {} };
/* needSite(頁面)：沒有正確的商店設定就不能顯示；before(路徑)：每次換頁前執行 */
export function startRouter(opts) { router = { ...router, ...opts }; window.addEventListener('hashchange', render); }
let renderNo = 0;
const BASE_TITLE = document.title;   // 商品頁會改標題，換頁時先還原
/* 在等待資料之前呼叫；之後用回傳的函式確認使用者還在同一頁，避免舊頁面蓋掉新頁面 */
export const pageGuard = () => { const n = renderNo; return () => n === renderNo; };

export async function render() {
  renderNo++;
  const current = pageGuard();
  const raw = decode(location.hash.replace(/^#\/?/, ''));
  const [path] = raw.split('#');
  const [name, ...args] = path.split('/').filter(Boolean);
  const fn = routes[name || 'home'] || routes.home;
  document.title = BASE_TITLE;
  router.before(path); closeModal();
  try {
    await whenSite(router.needSite(name));
    if (!current()) return;
    await fn(app, ...args);
  } catch (e) {
    console.error(e); if (!current()) return;
    app.innerHTML = `<div class="empty">頁面載入失敗：${esc(authError(e))}</div>`;
  }
  if (!current()) return;
  const anchor = raw.split('#')[1];
  if (anchor) document.getElementById(anchor)?.scrollIntoView(); else window.scrollTo({ top: 0, behavior: 'instant' });
}
/* 等商品載入；讀取失敗或開始讀取後 15 秒沒有回應就報錯。all = true 時等到管理員的完整清單 */
export const whenProducts = (all = false) => new Promise((res, rej) => {
  const check = () => {
    if (S.productsReady && (!all || S.productsAll)) return res();
    if (S.productsError) return rej(S.productsError);
    if (Date.now() - watchAt > 15000) return rej(new Error());
    setTimeout(check, 50);
  };
  check();
});
let stopProducts = null, watchAt = 0;
/* onChange(可重畫)：商品有更新時呼叫；第一次載入由頁面自己等待，不需重畫 */
export function watchProducts(all, onChange) {
  if (stopProducts) stopProducts();
  watchAt = Date.now();
  S.productsError = null; S.productsAll = false;
  stopProducts = S.db.watchProducts((list) => {
    const first = !S.productsReady;
    S.products = list; S.productsReady = true; S.productsAll = all;
    onChange(!first || Date.now() - watchAt > 15000);
  }, (e) => { console.error(e); S.productsError = e; }, all);
}

/* ================================================================
   訂單顯示
   ================================================================ */
export function orderItemsHTML(o) {
  return `<div class="mini-items">${o.items.map((i) => `<div><span>${esc(i.name)}${i.option ? `（${esc(i.option)}）` : ''} <span class="nowrap">× ${i.qty}</span></span><span>${money(i.price * i.qty)}</span></div>`).join('')}
    <div style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><span>運費</span><span>${o.shippingFee ? money(o.shippingFee) : '免運'}</span></div>
    <div><b>總計</b><b>${money(o.total)}</b></div></div>`;
}
export function ordersTable(list, admin = false) {
  if (!list.length) return '<div class="empty" style="padding:30px">還沒有訂單</div>';
  return `<div class="table-wrap"><table class="table${admin ? ' orders' : ''}"><thead><tr><th>編號</th><th>日期</th>${admin ? '<th>顧客</th><th>付款</th>' : ''}<th>金額</th><th>狀態</th></tr></thead><tbody>
    ${list.map((o) => `<tr class="click" data-oid="${esc(o.id)}"><td>#${o.no}</td><td>${fmtDate(o.createdAt)}</td>
      ${admin ? `<td>${esc(o.customer.name)}</td><td>${PAY[o.payment]}</td>` : ''}<td>${money(o.total)}</td><td><span class="status ${o.status}">${STATUS[o.status]}</span></td></tr>`).join('')}
  </tbody></table></div>`;
}

/* 連上資料庫；失敗時顯示訊息並回傳 false */
export async function connect() {
  try { S.db = await dbReady; } catch (e) {
    app.innerHTML = `<div class="empty">網站載入失敗，請重新整理。<br><span class="small">${esc(e.message)}</span></div>`; return false;
  }
  reloadSite().catch(() => {});
  return true;
}
