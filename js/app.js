/* 前台入口：頁首頁尾、啟動。各頁內容在 js/pages/ */
import { CONFIG } from './config.js';
import { $, $$, S, connect, decode, esc, render, startRouter, watchProducts } from './core.js';
import { DEMO } from './db.js';
import { updateCartBadge } from './local.js';
import './pages/shop.js';
import './pages/checkout.js';
import './pages/order.js';
import './pages/member.js';
import './pages/info.js';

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
   商品更新時重畫頁面
   ================================================================ */
let rerenderOnProducts = false;

/* ================================================================
   啟動
   ================================================================ */
(async function boot() {
  chrome(); updateCartBadge();
  $('#announce').textContent = S.site.announcement; $('#announce').style.visibility = 'hidden';   // 先保留高度，載入設定後才顯示
  if (!(await connect())) return;
  startRouter({
    needSite: (name) => ['checkout', 'order'].includes(name),
    before(path) {
      $('#mainNav').classList.remove('open');
      $$('#mainNav a').forEach((a) => a.classList.toggle('active', decode(a.getAttribute('href')) === '#/' + path));
    },
  });
  const page = () => location.hash.replace(/^#\/?/, '').split('/')[0];
  watchProducts(false, (redraw) => {
    updateCartBadge();
    if (redraw && rerenderOnProducts && ['', 'home', 'shop', 'p', 'cart'].includes(page())) render();
  });
  let authed = false;
  S.db.onAuth((u) => {
    S.user = u;
    if (!authed) { authed = true; render(); rerenderOnProducts = true; return; }
    if (['account', 'checkout'].includes(page())) render();
  });
})();
