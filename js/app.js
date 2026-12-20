import { CONFIG } from './config.js';
import { dbReady, DEMO } from './db.js';

/* ================================================================
   共用工具
   ================================================================ */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => 'NT$ ' + Number(n || 0).toLocaleString('en-US');
export const SHIP = { '711': '7-11 超商取貨', family: '全家超商取貨' };
export const PAY = { bank: '銀行匯款', linepay: 'LINE Pay' };
export const STATUS = { pending: '待付款', reported: '已通知付款', paid: '已確認收款', shipped: '已出貨', done: '已完成', cancelled: '已取消' };
export const fmtDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const SAFE_URL = /^(https?:|data:image\/|images\/|\.\/|\/)/i;
export const safeUrl = (u) => (SAFE_URL.test(String(u || '').trim()) ? String(u).trim() : '');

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
  const m = {
    'auth/invalid-credential': '帳號或密碼錯誤', 'auth/wrong-password': '帳號或密碼錯誤', 'auth/user-not-found': '帳號或密碼錯誤',
    'auth/email-already-in-use': '這個 Email 已經註冊過了', 'auth/weak-password': '密碼至少需要 6 個字元',
    'auth/invalid-email': 'Email 格式不正確', 'auth/too-many-requests': '嘗試次數太多，請稍後再試',
    'permission-denied': '權限不足或資料驗證失敗',
  };
  return m[e && e.code] || (e && e.message) || '發生錯誤，請稍後再試';
}

/* ================================================================
   狀態
   ================================================================ */
export const S = { db: null, user: null, products: [], productsReady: false, site: structuredClone(CONFIG.site) };

const CART_KEY = 'zvon_cart';
export const cart = {
  get() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
  set(items) { localStorage.setItem(CART_KEY, JSON.stringify(items)); updateCartBadge(); },
  add(id, option, qty) {
    const items = this.get(); const f = items.find((i) => i.id === id && i.option === option);
    if (f) f.qty += qty; else items.push({ id, option, qty });
    this.set(items);
  },
  clear() { this.set([]); },
  /* 用最新商品資料計算購物車內容 */
  lines() {
    return this.get().map((i) => {
      const p = S.products.find((x) => x.id === i.id);
      return p && p.active !== false ? { ...i, p, price: Number(p.price), sum: Number(p.price) * i.qty } : null;
    }).filter(Boolean);
  },
};
function updateCartBadge() {
  const n = cart.get().reduce((a, i) => a + i.qty, 0);
  const b = $('#cartCount'); b.textContent = n; b.hidden = !n;
}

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
export async function reloadSite() {
  S.site = mergeSite(await S.db.getSite().catch(() => null));
  $('#announce').textContent = S.site.announcement || '';
}

/* ================================================================
   Logo / 頁首頁尾
   ================================================================ */
const SPRIG = `<svg class="sprig" viewBox="0 0 26 40" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round"><path d="M13 39C12.6 28 13.4 16 13 4"/><path d="M13 26C9 24 7 20.5 6.6 17"/><path d="M13 21C17 19 19 15.5 19.4 12"/><path d="M13 15C10 13.5 8.8 11 8.6 8.5"/><path d="M13 11C15.5 9.5 16.6 7.5 16.8 5"/><g fill="currentColor" stroke="none"><circle cx="6.6" cy="16.4" r="1.2"/><circle cx="19.4" cy="11.4" r="1.2"/><circle cx="8.6" cy="8" r="1"/><circle cx="16.8" cy="4.6" r="1"/><circle cx="13" cy="3.6" r="1.2"/></g></svg>`;
function logoHTML(sprig = true) {
  const b = CONFIG.brand;
  if (b.logoUrl) return `<img src="${esc(b.logoUrl)}" alt="${esc(b.name)}">`;
  return `<span class="wordmark ${sprig ? 'with-sprig' : ''}">${sprig ? SPRIG : ''}<span class="wordmark"><span class="w1">${esc(b.name)}</span><span class="w2">${esc(b.subtitle)}</span></span></span>`;
}
function chrome() {
  const b = CONFIG.brand;
  $('#logo').innerHTML = logoHTML(false);
  $('#footerLogo').innerHTML = logoHTML(false);
  $('#footerDesc').textContent = b.description;
  $('#footerSocial').innerHTML = [
    b.instagram && `<a href="${esc(b.instagram)}" target="_blank" rel="noopener">Instagram</a>`,
    b.line && `<a href="${esc(b.line)}" target="_blank" rel="noopener">LINE 官方帳號</a>`,
    b.email && `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>`,
  ].filter(Boolean).join('');
  $('#copyright').textContent = `© ${new Date().getFullYear()} ${b.name} ${b.subtitle}. All rights reserved.`;
  $('#menuBtn').onclick = () => $('#mainNav').classList.toggle('open');
  if (DEMO) document.body.insertAdjacentHTML('beforeend', '<div class="demo-flag">示範模式・資料只存在這台電腦</div>');
}

/* ================================================================
   路由
   ================================================================ */
const app = $('#app');
const routes = {};
export function route(name, fn) { routes[name] = fn; }
export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

async function render() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [path] = raw.split('#');
  const [name, ...args] = path.split('/').filter(Boolean);
  const fn = routes[name || 'home'] || routes.home;
  $('#mainNav').classList.remove('open');
  $$('#mainNav a').forEach((a) => a.classList.toggle('active', decodeURIComponent(a.getAttribute('href')) === '#/' + path));
  closeModal();
  try { await fn(app, ...args); } catch (e) { console.error(e); app.innerHTML = `<div class="empty">頁面載入失敗：${esc(authError(e))}</div>`; }
  const anchor = raw.split('#')[1];
  if (anchor) document.getElementById(anchor)?.scrollIntoView(); else window.scrollTo({ top: 0, behavior: 'instant' });
}
let rerenderOnProducts = false;
export const whenProducts = () => new Promise((res) => {
  if (S.productsReady) return res();
  const t = setInterval(() => { if (S.productsReady) { clearInterval(t); res(); } }, 50);
});

/* ================================================================
   商品卡片
   ================================================================ */
const visible = () => S.products.filter((p) => p.active !== false).sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999));
const soldOut = (p) => typeof p.stock === 'number' && p.stock <= 0;
const img0 = (p) => safeUrl(p.images && p.images[0]) || 'images/placeholder.svg';
function cardHTML(p) {
  return `<a class="pcard" href="#/p/${esc(p.id)}">
    <div class="thumb"><img loading="lazy" src="${esc(img0(p))}" alt="${esc(p.name)}">
      ${soldOut(p) ? '<span class="tag out">已售完</span>' : p.isNew ? '<span class="tag">NEW</span>' : ''}</div>
    <div class="name">${esc(p.name)}</div><div class="price">${money(p.price)}</div></a>`;
}

/* ================================================================
   首頁
   ================================================================ */
route('home', async (el) => {
  await whenProducts();
  const items = visible();
  const news = items.filter((p) => p.isNew).slice(0, 8);
  const hero = safeUrl(S.site.heroImage) || 'images/hero.svg';
  el.innerHTML = `
  <section class="hero"><div class="hero-bg" style="background-image:url('${esc(hero)}')"></div>
    <div class="hero-inner">
      <div class="kicker">${esc(CONFIG.brand.tagline.toUpperCase())}</div>
      <h1>${esc(CONFIG.brand.name)}</h1>
      <p>${esc(S.site.heroText || CONFIG.brand.description)}</p>
      <a class="btn" href="#/shop">SHOP NOW</a>
    </div></section>
  ${news.length ? `<section class="section wrap"><div class="section-title"><span class="en">New Arrivals</span><span class="zh">新品上架</span></div>
    <div class="grid">${news.map(cardHTML).join('')}</div></section>` : ''}
  <section class="section wrap" style="padding-top:20px"><div class="section-title"><span class="en">Collection</span><span class="zh">商品分類</span></div>
    <div class="filters">${CONFIG.categories.map((c) => `<a class="chip" href="#/shop/${esc(c)}">${esc(c)}</a>`).join('')}</div>
    <div class="grid">${items.slice(0, 8).map(cardHTML).join('')}</div>
    <div style="text-align:center;margin-top:36px"><a class="btn ghost" href="#/shop">查看所有商品</a></div></section>
  <section class="section" style="background:var(--paper)"><div class="wrap features">
    <div><span class="en">Handmade</span><p>每一件飾品都是手工製作，<br>細節與溫度並存</p></div>
    <div><span class="en">Selection</span><p>挑選日常好搭的質感選品，<br>送禮自用都適合</p></div>
    <div><span class="en">Custom</span><p>提供客製飾品與婚禮小物，<br>歡迎私訊討論</p></div>
  </div></section>
  <section class="section wrap" style="text-align:center">
    <div class="section-title"><span class="en">Shipping</span><span class="zh">購物資訊</span></div>
    <p class="muted">滿 ${money(S.site.freeShippingThreshold)} 免運・7-11／全家超商取貨・銀行匯款／LINE Pay</p>
    <a class="btn ghost sm" href="#/guide">購物說明</a></section>`;
});

/* ================================================================
   商品列表
   ================================================================ */
route('shop', async (el, cat) => {
  await whenProducts();
  let kw = '', sort = 'default';
  el.innerHTML = `<div class="page-head wrap"><h1>${cat === 'new' ? '新品' : esc(cat || '所有商品')}</h1></div>
    <section class="wrap" style="padding-bottom:70px">
      <div class="filters"><a class="chip ${!cat ? 'on' : ''}" href="#/shop">全部</a><a class="chip ${cat === 'new' ? 'on' : ''}" href="#/shop/new">新品</a>
      ${CONFIG.categories.map((c) => `<a class="chip ${cat === c ? 'on' : ''}" href="#/shop/${esc(c)}">${esc(c)}</a>`).join('')}</div>
      <div class="toolbar"><input id="kw" type="search" placeholder="搜尋商品"><select id="sort">
        <option value="default">推薦排序</option><option value="new">最新上架</option><option value="low">價格低到高</option><option value="high">價格高到低</option></select></div>
      <div id="list"></div></section>`;
  const draw = () => {
    let list = visible();
    if (cat === 'new') list = list.filter((p) => p.isNew); else if (cat) list = list.filter((p) => p.category === cat);
    if (kw) list = list.filter((p) => (p.name + (p.description || '')).toLowerCase().includes(kw));
    if (sort === 'low') list.sort((a, b) => a.price - b.price);
    if (sort === 'high') list.sort((a, b) => b.price - a.price);
    if (sort === 'new') list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    $('#list').innerHTML = list.length ? `<div class="grid">${list.map(cardHTML).join('')}</div>` : '<div class="empty">目前沒有符合的商品</div>';
  };
  $('#kw').oninput = (e) => { kw = e.target.value.trim().toLowerCase(); draw(); };
  $('#sort').onchange = (e) => { sort = e.target.value; draw(); };
  draw();
});

/* ================================================================
   商品頁
   ================================================================ */
route('p', async (el, id) => {
  await whenProducts();
  const p = S.products.find((x) => x.id === id && x.active !== false);
  if (!p) { el.innerHTML = '<div class="empty">找不到這個商品 <br><br><a class="btn ghost sm" href="#/shop">回商品列表</a></div>'; return; }
  const imgs = (p.images || []).map(safeUrl).filter(Boolean);
  if (!imgs.length) imgs.push('images/placeholder.svg');
  const opts = p.options || [];
  let opt = opts[0] || '', qty = 1;
  const out = soldOut(p);
  document.title = `${p.name}｜${CONFIG.brand.name} Accessories`;
  el.innerHTML = `<div class="wrap product">
    <div class="gallery"><div class="main"><img id="mainImg" src="${esc(imgs[0])}" alt="${esc(p.name)}"></div>
      ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((u, i) => `<img src="${esc(u)}" data-i="${i}" class="${i ? '' : 'on'}" alt="">`).join('')}</div>` : ''}</div>
    <div class="pinfo">
      <div class="crumb"><a href="#/shop">SHOP</a> / <a href="#/shop/${esc(p.category)}">${esc(p.category || '')}</a></div>
      <h1>${esc(p.name)}</h1><div class="price">${money(p.price)}</div>
      ${opts.length ? `<div class="field"><label>款式</label><div class="opts">${opts.map((o, i) => `<button class="chip ${i ? '' : 'on'}" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div></div>` : ''}
      <div class="field"><label>數量</label><div class="qty"><button id="qm">−</button><span id="qv">1</span><button id="qp">＋</button></div>
        ${typeof p.stock === 'number' && p.stock > 0 && p.stock <= 3 ? `<div class="hint">僅剩 ${p.stock} 件</div>` : ''}</div>
      <div class="buy-row">
        <button class="btn ghost" id="addBtn" ${out ? 'disabled' : ''}>${out ? '已售完' : '加入購物車'}</button>
        <button class="btn" id="buyBtn" ${out ? 'disabled' : ''}>立即購買</button></div>
      <div class="desc">${esc(p.description || '')}</div>
      <div class="info-list">
        <div>・滿 ${money(S.site.freeShippingThreshold)} 免運，未滿運費 ${money(S.site.shippingFees['711'])}</div>
        <div>・7-11／全家超商取貨，付款確認後約 3–5 個工作天出貨</div>
        <div>・付款方式：銀行匯款、LINE Pay</div>
        <div>・手作商品每件略有差異，屬正常現象</div></div>
    </div></div>`;
  $$('.thumbs img', el).forEach((im) => im.onclick = () => { $('#mainImg').src = im.src; $$('.thumbs img').forEach((x) => x.classList.toggle('on', x === im)); });
  $$('.opts .chip', el).forEach((b) => b.onclick = () => { opt = b.dataset.o; $$('.opts .chip').forEach((x) => x.classList.toggle('on', x === b)); });
  const max = typeof p.stock === 'number' ? p.stock : 99;
  $('#qm').onclick = () => { qty = Math.max(1, qty - 1); $('#qv').textContent = qty; };
  $('#qp').onclick = () => { qty = Math.min(max, qty + 1); $('#qv').textContent = qty; };
  const add = () => {
    const inCart = cart.get().filter((i) => i.id === p.id).reduce((a, i) => a + i.qty, 0);
    if (inCart + qty > max) { toast(`庫存不足，最多可購買 ${max} 件`); return false; }
    cart.add(p.id, opt, qty); return true;
  };
  $('#addBtn').onclick = () => { if (add()) toast('已加入購物車'); };
  $('#buyBtn').onclick = () => { if (add()) go('#/cart'); };
});

/* ================================================================
   購物車
   ================================================================ */
function freeBar(subtotal) {
  const th = Number(S.site.freeShippingThreshold); const pct = Math.min(100, (subtotal / th) * 100);
  return `<div class="free-bar">${subtotal >= th ? '已達免運門檻' : `再買 ${money(th - subtotal)} 即可免運`}<div class="bar"><i style="width:${pct}%"></i></div></div>`;
}
route('cart', async (el) => {
  await whenProducts();
  const draw = () => {
    const lines = cart.lines();
    if (!lines.length) { el.innerHTML = '<div class="page-head wrap"><h1>購物車</h1></div><div class="empty">購物車是空的<br><br><a class="btn" href="#/shop">去逛逛</a></div>'; return; }
    const sub = lines.reduce((a, l) => a + l.sum, 0);
    el.innerHTML = `<div class="page-head wrap"><h1>購物車</h1></div><div class="wrap two-col">
      <div>${lines.map((l, i) => `<div class="line-item"><a href="#/p/${esc(l.id)}"><img src="${esc(img0(l.p))}" alt=""></a>
        <div><div class="nm">${esc(l.p.name)}</div>${l.option ? `<div class="opt">${esc(l.option)}</div>` : ''}<div class="opt">${money(l.price)}</div>
          <div class="qty" style="margin-top:6px"><button data-d="-1" data-i="${i}">−</button><span>${l.qty}</span><button data-d="1" data-i="${i}">＋</button></div>
          <div><button class="rm" data-rm="${i}">移除</button></div></div>
        <div>${money(l.sum)}</div></div>`).join('')}</div>
      <div class="card summary"><h3>訂單摘要</h3>
        <div class="sum-row"><span>小計</span><span>${money(sub)}</span></div>
        <div class="sum-row"><span>運費</span><span class="muted">${sub >= S.site.freeShippingThreshold ? '免運' : '結帳時計算'}</span></div>
        ${freeBar(sub)}
        <a class="btn block" href="#/checkout" style="margin-top:16px">前往結帳</a>
        <a class="btn ghost block" href="#/shop" style="margin-top:10px">繼續購物</a></div></div>`;
    const raw = cart.get();
    const keyOf = (l) => raw.findIndex((r) => r.id === l.id && r.option === l.option);
    $$('[data-d]', el).forEach((b) => b.onclick = () => {
      const l = lines[b.dataset.i]; const items = cart.get(); const it = items[keyOf(l)];
      const max = typeof l.p.stock === 'number' ? l.p.stock : 99;
      it.qty = Math.min(max, Math.max(1, it.qty + Number(b.dataset.d)));
      cart.set(items); draw();
    });
    $$('[data-rm]', el).forEach((b) => b.onclick = () => { const items = cart.get(); items.splice(keyOf(lines[b.dataset.rm]), 1); cart.set(items); draw(); });
  };
  draw();
});

/* ================================================================
   結帳
   ================================================================ */
const STORE_FINDER = { '711': 'https://emap.pcsc.com.tw/', family: 'https://www.family.com.tw/Marketing/zh/Map' };
route('checkout', async (el) => {
  await whenProducts();
  const lines = cart.lines();
  if (!lines.length) { go('#/cart'); return; }
  const member = S.user ? await S.db.getMember(S.user.uid).catch(() => ({})) : {};
  const d = member.defaults || {};
  const st = { ship: d.ship || '', pay: '' };

  el.innerHTML = `<div class="page-head wrap"><h1>結帳</h1></div><form class="wrap two-col" id="ckForm" novalidate>
    <div>
      ${S.user ? '' : `<div class="notice" style="margin-bottom:26px">以訪客身分結帳。<a href="#/account" class="link-btn">登入會員</a>可查詢歷史訂單、自動帶入收件資料。</div>`}
      <div class="fsec"><h3><span class="n">1</span>購買人資料</h3>
        <div class="row"><div class="field"><label>姓名 *</label><input name="name" required value="${esc(d.name || member.name || '')}"></div>
        <div class="field"><label>手機 *</label><input name="phone" type="tel" inputmode="numeric" placeholder="09xxxxxxxx" required value="${esc(d.phone || '')}"></div></div>
        <div class="field"><label>Email *</label><input name="email" type="email" required value="${esc(d.email || S.user?.email || '')}"><div class="hint">訂單確認與出貨通知會寄到這裡</div></div></div>

      <div class="fsec" id="shipping"><h3><span class="n">2</span>取貨方式</h3>
        ${Object.entries(SHIP).map(([k, v]) => `<label class="choice" data-ship="${k}"><input type="radio" name="ship" value="${k}">
          <div><b>${v}</b><div class="desc">運費 ${money(S.site.shippingFees[k])}，滿 ${money(S.site.freeShippingThreshold)} 免運</div></div></label>`).join('')}
        <div id="storeFields" hidden>
          <div class="row"><div class="field"><label>取貨門市名稱 *</label><input name="storeName" placeholder="例：信義門市" value="${esc(d.storeName || '')}"></div>
          <div class="field"><label>門市店號</label><input name="storeId" inputmode="numeric" placeholder="例：123456" value="${esc(d.storeId || '')}"></div></div>
          <div class="hint" style="margin-top:-8px;margin-bottom:12px">取件人姓名需與證件相同。不確定門市？<a id="finder" target="_blank" rel="noopener" class="link-btn">查詢門市</a></div></div></div>

      <div class="fsec"><h3><span class="n">3</span>付款方式</h3>
        <label class="choice" data-pay="bank"><input type="radio" name="pay" value="bank"><div><b>銀行匯款／ATM 轉帳</b><div class="desc">下單後顯示匯款帳號，請於 ${S.site.paymentDeadlineDays} 天內完成付款並回報末五碼</div></div></label>
        <label class="choice" data-pay="linepay"><input type="radio" name="pay" value="linepay"><div><b>LINE Pay</b><div class="desc">下單後顯示 LINE Pay 收款碼，掃碼付款後回報</div></div></label></div>

      <div class="fsec"><h3><span class="n">4</span>備註</h3>
        <div class="field"><textarea name="note" placeholder="客製需求、送禮包裝等（選填）"></textarea></div>
        ${S.user ? '<label class="small" style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input type="checkbox" name="saveDefaults" checked> 記住這次的收件資料</label>' : ''}
        <label class="small" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="agree" style="margin-top:6px"> <span>我已閱讀並同意<a href="#/guide" target="_blank" class="link-btn">購物說明</a>與<a href="#/privacy" target="_blank" class="link-btn">隱私權政策</a></span></label></div>
    </div>
    <div class="card summary"><h3>訂單內容</h3>
      <div class="mini-items">${lines.map((l) => `<div><span>${esc(l.p.name)}${l.option ? `（${esc(l.option)}）` : ''} × ${l.qty}</span><span>${money(l.sum)}</span></div>`).join('')}</div>
      <div id="sumBox"></div>
      <button class="btn block" id="submitBtn" style="margin-top:18px">確認下單</button>
      <p class="small muted" style="margin:10px 0 0">下單後請依指示付款，確認收款後依序出貨。</p></div>
  </form>`;

  const f = $('#ckForm');
  const sub = lines.reduce((a, l) => a + l.sum, 0);
  const sum = () => {
    const fee = shippingFee(sub, st.ship);
    $('#sumBox').innerHTML = `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:8px">
      <div class="sum-row"><span>小計</span><span>${money(sub)}</span></div>
      <div class="sum-row"><span>運費</span><span>${!st.ship ? '請選擇取貨方式' : fee ? money(fee) : '免運'}</span></div>
      ${freeBar(sub)}<div class="sum-row total"><span>總計</span><span>${money(sub + fee)}</span></div></div>`;
  };
  const pick = (type, v) => {
    st[type] = v;
    $$(`[data-${type}]`, f).forEach((c) => { c.classList.toggle('on', c.dataset[type] === v); c.querySelector('input').checked = c.dataset[type] === v; });
    if (type === 'ship') { $('#storeFields').hidden = false; $('#finder').href = STORE_FINDER[v]; }
    sum();
  };
  $$('[data-ship]', f).forEach((c) => c.onclick = (e) => { e.preventDefault(); pick('ship', c.dataset.ship); });
  $$('[data-pay]', f).forEach((c) => c.onclick = (e) => { e.preventDefault(); pick('pay', c.dataset.pay); });
  if (st.ship) pick('ship', st.ship);
  sum();

  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    const err = !v.name.trim() ? '請填寫姓名'
      : !/^09\d{8}$/.test(v.phone.replace(/\D/g, '')) ? '請填寫正確的手機號碼（09 開頭 10 碼）'
      : !/^\S+@\S+\.\S+$/.test(v.email) ? '請填寫正確的 Email'
      : !st.ship ? '請選擇取貨方式' : !v.storeName.trim() ? '請填寫取貨門市'
      : !st.pay ? '請選擇付款方式' : !v.agree ? '請勾選同意購物說明與隱私權政策' : '';
    if (err) { toast(err); return; }
    const now = cart.lines();       // 以最新價格與庫存再確認一次
    if (now.length > 10) { toast('一筆訂單最多 10 種商品，請分開下單'); return; }
    for (const l of now) if (typeof l.p.stock === 'number' && l.qty > l.p.stock) { toast(`「${l.p.name}」庫存不足`); return; }
    const subtotal = now.reduce((a, l) => a + l.sum, 0);
    const fee = shippingFee(subtotal, st.ship);
    const order = {
      userId: S.user ? S.user.uid : null,
      customer: { name: v.name.trim(), phone: v.phone.replace(/\D/g, ''), email: v.email.trim() },
      shipping: { method: st.ship, storeName: v.storeName.trim(), storeId: (v.storeId || '').trim() },
      payment: st.pay,
      items: now.map((l) => ({ id: l.id, name: l.p.name, price: l.price, qty: l.qty, option: l.option || '' })),
      subtotal, shippingFee: fee, total: subtotal + fee,
      note: (v.note || '').trim().slice(0, 500), status: 'pending',
    };
    const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = '送出中…';
    try {
      const { id, no } = await S.db.createOrder(order);
      if (S.user && v.saveDefaults) S.db.saveMember(S.user.uid, { defaults: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email, ship: st.ship, storeName: order.shipping.storeName, storeId: order.shipping.storeId } }).catch(() => {});
      rememberOrder(id);
      cart.clear();
      notifyEmail({ ...order, id, no });
      go('#/order/' + id + '/new');
    } catch (ex) {
      console.error(ex); toast('下單失敗：' + authError(ex)); btn.disabled = false; btn.textContent = '確認下單';
    }
  };
});

/* 訪客訂單記在本機，方便回來查看 */
const MY_KEY = 'zvon_my_orders';
export const myLocalOrders = () => { try { return JSON.parse(localStorage.getItem(MY_KEY)) || []; } catch { return []; } };
function rememberOrder(id) { const a = myLocalOrders().filter((x) => x !== id); a.unshift(id); localStorage.setItem(MY_KEY, JSON.stringify(a.slice(0, 30))); }

/* EmailJS 訂單通知（有設定才寄） */
async function notifyEmail(o) {
  const ej = CONFIG.emailjs;
  if (!ej.publicKey || !ej.serviceId) return;
  try {
    if (!window.emailjs) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    window.emailjs.init({ publicKey: ej.publicKey });
    const params = {
      order_no: o.no, order_url: location.origin + location.pathname + '#/order/' + o.id,
      customer_name: o.customer.name, customer_email: o.customer.email, customer_phone: o.customer.phone,
      items: o.items.map((i) => `${i.name}${i.option ? `（${i.option}）` : ''} × ${i.qty}　${money(i.price * i.qty)}`).join('\n'),
      shipping: `${SHIP[o.shipping.method]}　${o.shipping.storeName} ${o.shipping.storeId}`, payment: PAY[o.payment],
      total: money(o.total), note: o.note || '—', seller_email: ej.sellerEmail,
    };
    if (ej.templateSeller) window.emailjs.send(ej.serviceId, ej.templateSeller, params);
    if (ej.templateCustomer) window.emailjs.send(ej.serviceId, ej.templateCustomer, params);
  } catch (e) { console.warn('Email 通知失敗', e); }
}

/* ================================================================
   訂單頁（付款資訊＋回報付款）
   ================================================================ */
export function payInfoHTML(o) {
  const s = S.site;
  if (o.payment === 'bank') {
    const b = s.bank;
    return `<div class="pay-box"><b>銀行匯款資訊</b>
      <div class="kv" style="margin-top:10px"><dt>應付金額</dt><dd class="amt">${money(o.total)}</dd>
      <dt>銀行</dt><dd>${esc(b.bankName || '（尚未設定）')} ${b.bankCode ? `（${esc(b.bankCode)}）` : ''}</dd>
      <dt>帳號</dt><dd class="acct">${esc(b.account || '（尚未設定）')} ${b.account ? `<button class="link-btn small" id="copyAcct" type="button">複製</button>` : ''}</dd>
      ${b.holder ? `<dt>戶名</dt><dd>${esc(b.holder)}</dd>` : ''}</div></div>`;
  }
  const lp = s.linePay;
  return `<div class="pay-box" style="text-align:center"><b>LINE Pay 付款</b><div class="amt" style="margin-top:6px">${money(o.total)}</div>
    ${safeUrl(lp.qrImage) ? `<img class="qr" src="${esc(safeUrl(lp.qrImage))}" alt="LINE Pay 收款碼">` : '<p class="muted">（店家尚未設定收款碼）</p>'}
    ${/^https:\/\//.test(lp.link || '') ? `<a class="btn gold sm" href="${esc(lp.link)}" target="_blank" rel="noopener">開啟 LINE Pay 付款</a>` : ''}
    <p class="small muted" style="margin-bottom:0">用 LINE 掃描 QR Code，輸入金額 ${money(o.total)} 完成付款</p></div>`;
}
export function orderItemsHTML(o) {
  return `<div class="mini-items">${o.items.map((i) => `<div><span>${esc(i.name)}${i.option ? `（${esc(i.option)}）` : ''} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`).join('')}
    <div style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px"><span>運費</span><span>${o.shippingFee ? money(o.shippingFee) : '免運'}</span></div>
    <div><b>總計</b><b>${money(o.total)}</b></div></div>`;
}
const TRACK = { '711': 'https://eservice.7-11.com.tw/e-tracking/search.aspx', family: 'https://fmec.famiport.com.tw/FP_Entrance/QueryBox' };

route('order', async (el, id, fresh) => {
  el.innerHTML = '<div class="loading">讀取訂單中…</div>';
  const o = await S.db.getOrder(id);
  if (!o) { el.innerHTML = '<div class="empty">找不到這筆訂單</div>'; return; }
  const flow = ['pending', 'reported', 'paid', 'shipped', 'done'];
  const at = flow.indexOf(o.status);
  const due = new Date(new Date(o.createdAt).getTime() + S.site.paymentDeadlineDays * 864e5);
  el.innerHTML = `<div class="wrap order-box">
    <div class="page-head" style="padding-bottom:0">${fresh ? '<div class="en muted" style="font-size:14px">THANK YOU</div><h1>訂單已成立</h1>' : '<h1>訂單資訊</h1>'}
      <p>訂單編號 <b>#${o.no}</b>　<span class="status ${o.status}">${STATUS[o.status]}</span></p></div>
    ${o.status !== 'cancelled' ? `<div class="steps">${['下單', '通知付款', '確認收款', '已出貨', '完成'].map((t, i) => `<div class="${i <= at ? 'on' : ''}">${t}</div>`).join('')}</div>` : ''}
    ${fresh ? `<div class="notice ok" style="margin-bottom:16px">請把這個頁面加入書籤，或到 Email 查看訂單連結，之後可隨時回來查看進度。</div>` : ''}
    ${o.status === 'pending' ? `<div class="notice warn">請於 <b>${due.getMonth() + 1}/${due.getDate()}</b> 前完成付款，逾期未付款的訂單將會取消。</div>${payInfoHTML(o)}
      <div class="card"><h3 style="font-size:16px">付款完成後，請回報付款資訊</h3><form id="repForm">
        ${o.payment === 'bank' ? '<div class="field"><label>匯款帳號末五碼 *</label><input name="last5" inputmode="numeric" maxlength="5" placeholder="12345"></div>' : ''}
        <div class="row"><div class="field"><label>付款時間 *</label><input name="paidAt" type="datetime-local"></div>
        <div class="field"><label>付款金額</label><input name="amount" inputmode="numeric" value="${o.total}"></div></div>
        ${S.db.storageEnabled ? '<div class="field"><label>付款截圖（選填）</label><input name="proof" type="file" accept="image/*"></div>' : `<div class="hint" style="margin-bottom:12px">也可以把付款截圖私訊到 <a class="link-btn" href="${esc(CONFIG.brand.instagram)}" target="_blank" rel="noopener">Instagram</a>，並附上訂單編號 #${o.no}</div>`}
        <div class="field"><label>留言（選填）</label><input name="msg"></div>
        <button class="btn block" id="repBtn">送出付款通知</button></form></div>` : ''}
    ${o.status === 'reported' ? `<div class="notice">已收到你的付款通知，我們確認款項後會盡快安排出貨。</div>` : ''}
    ${o.status === 'shipped' || o.status === 'done' ? `<div class="notice ok">商品已寄出${o.trackingNo ? `，配送編號 <b>${esc(o.trackingNo)}</b>　<a class="link-btn" href="${TRACK[o.shipping.method]}" target="_blank" rel="noopener">查詢貨態</a>` : ''}</div>` : ''}
    ${o.status === 'cancelled' ? `<div class="notice">此訂單已取消${o.cancelReason ? `：${esc(o.cancelReason)}` : ''}</div>` : ''}
    <div class="card" style="margin-top:18px"><h3 style="font-size:16px">訂單明細</h3>${orderItemsHTML(o)}</div>
    <div class="card" style="margin-top:18px"><dl class="kv">
      <dt>下單時間</dt><dd>${fmtDate(o.createdAt)}</dd><dt>付款方式</dt><dd>${PAY[o.payment]}</dd>
      <dt>取貨方式</dt><dd>${SHIP[o.shipping.method]}</dd><dt>取貨門市</dt><dd>${esc(o.shipping.storeName)} ${esc(o.shipping.storeId)}</dd>
      <dt>取件人</dt><dd>${esc(o.customer.name)}　${esc(o.customer.phone)}</dd>${o.note ? `<dt>備註</dt><dd>${esc(o.note)}</dd>` : ''}</dl></div>
    <p style="text-align:center;margin-top:30px"><a class="btn ghost" href="#/shop">繼續逛逛</a></p></div>`;

  $('#copyAcct') && ($('#copyAcct').onclick = () => navigator.clipboard.writeText(S.site.bank.account.replace(/\D/g, '')).then(() => toast('已複製帳號')));
  const f = $('#repForm'); if (!f) return;
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  f.paidAt.value = nowLocal;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    if (o.payment === 'bank' && !/^\d{5}$/.test(v.last5 || '')) { toast('請填寫 5 位數的帳號末五碼'); return; }
    if (!v.paidAt) { toast('請填寫付款時間'); return; }
    const btn = $('#repBtn'); btn.disabled = true; btn.textContent = '送出中…';
    try {
      const report = { last5: v.last5 || '', paidAt: v.paidAt, amount: Number(v.amount) || 0, msg: (v.msg || '').slice(0, 300), at: new Date().toISOString(), proofUrl: '' };
      const file = f.proof && f.proof.files[0];
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('截圖檔案太大（上限 5MB）');
        report.proofUrl = await S.db.upload(file, `payments/${o.id}/${Date.now()}.${(file.name.split('.').pop() || 'jpg').toLowerCase()}`);
      }
      await S.db.reportPayment(o.id, report);
      toast('已送出付款通知，謝謝你！'); render();
    } catch (ex) { toast('送出失敗：' + authError(ex)); btn.disabled = false; btn.textContent = '送出付款通知'; }
  };
});

/* ================================================================
   會員
   ================================================================ */
route('account', async (el) => {
  if (!S.user) return authView(el);
  const m = await S.db.getMember(S.user.uid).catch(() => ({}));
  const [mine, local] = await Promise.all([
    S.db.myOrders(S.user.uid).catch(() => []),
    Promise.all(myLocalOrders().map((id) => S.db.getOrder(id).catch(() => null))),
  ]);
  const seen = new Set(mine.map((o) => o.id));
  const all = [...mine, ...local.filter((o) => o && !seen.has(o.id))].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  el.innerHTML = `<div class="page-head wrap"><h1>會員中心</h1><p class="muted small">${esc(m.name || '')} ${esc(S.user.email)}</p></div>
  <div class="wrap" style="max-width:860px;padding-bottom:70px">
    ${S.user.isAdmin ? '<div class="notice ok" style="margin-bottom:20px">你是管理員。<a class="link-btn" href="#/admin">進入管理後台 →</a></div>' : ''}
    <h3>我的訂單</h3>${ordersTable(all)}
    <div style="margin-top:36px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn ghost sm" id="logoutBtn">登出</button></div>
    <p class="small muted" style="margin-top:30px">會員 ID：<code>${esc(S.user.uid)}</code>（設定管理員時會用到）</p></div>`;
  $('#logoutBtn').onclick = async () => { await S.db.logout(); toast('已登出'); go('#/'); };
});
export function ordersTable(list, admin = false) {
  if (!list.length) return '<div class="empty" style="padding:30px">還沒有訂單</div>';
  return `<div class="table-wrap"><table class="table"><thead><tr><th>編號</th><th>日期</th>${admin ? '<th>顧客</th><th>付款</th>' : ''}<th>金額</th><th>狀態</th></tr></thead><tbody>
    ${list.map((o) => `<tr class="click" data-oid="${esc(o.id)}"><td>#${o.no}</td><td>${fmtDate(o.createdAt)}</td>
      ${admin ? `<td>${esc(o.customer.name)}</td><td>${PAY[o.payment]}</td>` : ''}<td>${money(o.total)}</td><td><span class="status ${o.status}">${STATUS[o.status]}</span></td></tr>`).join('')}
  </tbody></table></div>`;
}
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-oid]');
  if (tr && !tr.closest('[data-admin]')) go('#/order/' + tr.dataset.oid);
});

function authView(el, mode = 'login') {
  const local = myLocalOrders();
  el.innerHTML = `<div class="page-head wrap"><h1>${mode === 'login' ? '會員登入' : mode === 'register' ? '加入會員' : '忘記密碼'}</h1></div>
  <div class="wrap auth-box"><div class="card"><form id="authForm">
    ${mode === 'register' ? '<div class="field"><label>姓名</label><input name="name" required></div>' : ''}
    <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" required></div>
    ${mode !== 'reset' ? `<div class="field"><label>密碼</label><input name="pwd" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required minlength="6">${mode === 'register' ? '<div class="hint">至少 6 個字元</div>' : ''}</div>` : ''}
    <button class="btn block">${mode === 'login' ? '登入' : mode === 'register' ? '註冊' : '寄送重設密碼信'}</button></form>
    <p class="small" style="text-align:center;margin:16px 0 0">
      ${mode === 'login' ? '<button class="link-btn" data-m="register">加入會員</button>　|　<button class="link-btn" data-m="reset">忘記密碼</button>' : '<button class="link-btn" data-m="login">回到登入</button>'}</p></div>
    ${DEMO && mode === 'login' ? `<p class="small muted" style="text-align:center">示範模式管理員：${esc(CONFIG.demoAdmin.email)} / ${esc(CONFIG.demoAdmin.password)}</p>` : ''}
    ${local.length ? `<div style="margin-top:30px"><h3 style="font-size:16px">這台裝置的訂單</h3><div id="localOrders" class="muted small">讀取中…</div></div>` : ''}</div>`;
  $$('[data-m]', el).forEach((b) => b.onclick = () => authView(el, b.dataset.m));
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try {
      if (mode === 'login') { await S.db.login(v.email.trim(), v.pwd); toast('登入成功'); }
      else if (mode === 'register') { await S.db.register(v.email.trim(), v.pwd, v.name.trim()); toast('註冊成功，歡迎加入！'); }
      else { await S.db.resetPassword(v.email.trim()); toast('已寄出重設密碼信，請到信箱查看'); authView(el, 'login'); }
    } catch (ex) { toast(authError(ex)); btn.disabled = false; }
  };
  if (local.length) Promise.all(local.map((id) => S.db.getOrder(id).catch(() => null))).then((os) => {
    const box = $('#localOrders'); if (box) box.innerHTML = ordersTable(os.filter(Boolean));
  });
}

/* ================================================================
   靜態頁
   ================================================================ */
route('guide', (el) => {
  const s = S.site;
  el.innerHTML = `<div class="page-head wrap"><h1>購物說明</h1></div><div class="wrap prose">
  <h2 id="order">訂購流程</h2><ol><li>將商品加入購物車，填寫取件資料並選擇付款方式。</li><li>下單後依頁面指示完成付款，並在訂單頁「回報付款」。</li>
    <li>確認收款後，約 3–5 個工作天出貨（客製商品依個別說明）。</li><li>商品到店後會收到簡訊通知，請於 7 天內取貨。</li></ol>
  <h2 id="payment">付款方式</h2><ul><li><b>銀行匯款／ATM 轉帳</b>：下單後顯示匯款帳號，付款後回報帳號末五碼。</li>
    <li><b>LINE Pay</b>：下單後顯示 LINE Pay 收款碼，掃碼付款後回報。</li>
    <li>請於下單後 ${s.paymentDeadlineDays} 天內完成付款，逾期訂單將取消。</li></ul>
  <h2 id="shipping">運送方式與運費</h2><ul><li>7-11 超商取貨：運費 ${money(s.shippingFees['711'])}</li><li>全家超商取貨：運費 ${money(s.shippingFees.family)}</li>
    <li><b>單筆訂單滿 ${money(s.freeShippingThreshold)} 免運。</b></li><li>目前僅提供台灣本島寄送。</li></ul>
  <h2 id="return">退換貨</h2><ul><li>依消費者保護法，享有商品到貨 7 天鑑賞期（鑑賞期非試用期）。</li>
    <li>耳環等貼身飾品基於衛生考量，拆封後恕不退換；客製商品屬個人化商品，不適用 7 天鑑賞期。</li>
    <li>如收到商品有瑕疵，請於取貨 3 天內拍照私訊我們，我們會盡快為你處理。</li></ul>
  <h2>飾品保養</h2><ul><li>避免碰水、流汗、香水與保養品，配戴後以軟布擦拭。</li><li>不配戴時放入夾鏈袋，隔絕空氣可減緩氧化。</li></ul>
  <h2>聯絡我們</h2><p>有任何問題歡迎私訊 <a class="link-btn" href="${esc(CONFIG.brand.instagram)}" target="_blank" rel="noopener">Instagram</a>，我們會盡快回覆。</p></div>`;
});
route('about', (el) => {
  el.innerHTML = `<div class="page-head wrap"><h1 class="en" style="font-size:34px">About ZVON</h1></div>
  <div class="wrap" style="padding:20px 20px 80px"><div class="split">
    ${safeUrl(S.site.aboutImage) ? `<div class="ph" style="background-image:url('${esc(safeUrl(S.site.aboutImage))}')"></div>` : '<div class="ph ph-logo"><img src="images/logo.png" alt="ZVON Accessories logo"></div>'}
    <div><p class="en muted">Handmade · Selection</p>
      <p style="white-space:pre-line">${esc(S.site.aboutText || 'ZVON 是一個手作飾品與選品品牌。\n\n我們相信飾品是日常裡的小小儀式感，用簡約的線條與溫柔的材質，陪你度過每一個值得被記住的時刻。\n\n除了現貨商品，也提供客製飾品與婚禮小物，歡迎私訊討論。')}</p>
      <a class="btn ghost sm" href="${esc(CONFIG.brand.instagram)}" target="_blank" rel="noopener">Follow on Instagram</a></div></div></div>`;
});
route('privacy', (el) => {
  el.innerHTML = `<div class="page-head wrap"><h1>隱私權政策</h1></div><div class="wrap prose">
  <p>${esc(CONFIG.brand.name)}（以下稱本店）重視你的隱私，以下說明本店如何蒐集與使用你的個人資料。</p>
  <h2>蒐集的資料</h2><ul><li>購買人姓名、手機、Email、取貨門市。</li><li>你回報的付款資訊（帳號末五碼、付款時間、付款截圖）。</li><li>會員註冊的 Email 與姓名。</li></ul>
  <p><b>本店不會蒐集、也無法取得你的完整銀行帳號、信用卡號或 LINE Pay 帳戶密碼。</b></p>
  <h2>使用目的</h2><p>僅用於訂單處理、出貨、客服聯繫與付款核對，不會提供給與訂單無關的第三方。</p>
  <h2>資料提供對象</h2><ul><li>物流：統一超商（7-ELEVEN）、全家便利商店，用於超商取貨。</li><li>系統服務：Google Firebase（資料儲存與會員登入）。</li></ul>
  <h2>你的權利</h2><p>你可以隨時私訊本店查詢、更正或要求刪除你的個人資料。</p>
  <h2>Cookie 與本機儲存</h2><p>本網站使用瀏覽器本機儲存空間保存購物車內容與登入狀態，不用於廣告追蹤。</p></div>`;
});
route('admin', async (el, ...args) => {
  const m = await import('./admin.js');
  return m.adminView(el, ...args);
});

/* ================================================================
   啟動
   ================================================================ */
(async function boot() {
  chrome(); updateCartBadge();
  $('#announce').textContent = S.site.announcement;
  try { S.db = await dbReady; } catch (e) {
    app.innerHTML = `<div class="empty">網站載入失敗，請重新整理。<br><span class="small">${esc(e.message)}</span></div>`; return;
  }
  reloadSite();
  S.db.watchProducts((list) => {
    S.products = list; const first = !S.productsReady; S.productsReady = true; updateCartBadge();
    const r = location.hash.replace(/^#\/?/, '').split('/')[0];
    if (!first && rerenderOnProducts && ['', 'home', 'shop', 'p', 'cart'].includes(r)) render();
  });
  let authed = false;
  S.db.onAuth((u) => {
    S.user = u;
    if (!authed) { authed = true; render(); rerenderOnProducts = true; return; }
    const r = location.hash.replace(/^#\/?/, '').split('/')[0];
    if (['account', 'admin', 'checkout'].includes(r)) render();
  });
  window.addEventListener('hashchange', render);
})();
