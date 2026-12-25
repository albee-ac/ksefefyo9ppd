/* 前台：首頁、商品列表、商品頁 */
import { CONFIG } from '../config.js';
import { $, $$, S, esc, go, money, pageGuard, route, safeUrl, toast, whenProducts } from '../core.js';
import { cart } from '../local.js';
import { linePayOn } from '../pay.js';

/* ================================================================
   商品卡片
   ================================================================ */
const visible = () => S.products.filter((p) => p.active !== false).sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999));
const soldOut = (p) => typeof p.stock === 'number' && p.stock <= 0;
export const img0 = (p) => safeUrl(p.images && p.images[0]) || 'images/placeholder.svg';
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
  const current = pageGuard(); await whenProducts(); if (!current()) return;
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
    <p class="muted">滿 ${money(S.site.freeShippingThreshold)} 免運・7-11／全家超商取貨・銀行匯款${linePayOn() ? '／LINE Pay' : ''}</p>
    <a class="btn ghost sm" href="#/guide">購物說明</a></section>`;
});

/* ================================================================
   商品列表
   ================================================================ */
route('shop', async (el, cat) => {
  const current = pageGuard(); await whenProducts(); if (!current()) return;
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
  const current = pageGuard(); await whenProducts(); if (!current()) return;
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
        <div>・付款方式：銀行匯款${linePayOn() ? '、LINE Pay' : ''}</div>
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
