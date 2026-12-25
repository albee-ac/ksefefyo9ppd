/* 管理後台：訂單、商品、商店設定 */
import { CONFIG } from './config.js';
import { DEMO } from './db.js';
import { S, $, $$, esc, money, toast, openModal, closeModal, go, STATUS, SHIP, PAY, fmtDate, ordersTable, orderItemsHTML,
  shippingFee, reloadSite, authError, safeUrl, route, render, startRouter, watchProducts, whenProducts, pageGuard, connect } from './core.js';

const TABS = [['orders', '訂單'], ['products', '商品'], ['settings', '商店設定']];
let unsub = null;
let orders = [];
let tab = 'orders';
let filter = 'todo';
let keyword = '';

/* 後台只能用 Google 帳號登入，由 Google 的兩步驟驗證把關 */
const LOGIN_ERRORS = {
  'auth/popup-blocked': '瀏覽器擋住了登入視窗，請允許彈出式視窗後再試一次',
  'auth/popup-closed-by-user': '登入視窗已關閉，尚未登入',
  'auth/cancelled-popup-request': '登入視窗已關閉，尚未登入',
  'auth/network-request-failed': '連線失敗，請檢查網路後再試一次',
};
function loginView(el) {
  el.innerHTML = `<div class="page-head wrap"><h1>登入</h1></div><div class="wrap auth-box"><div class="card">
    <button class="btn block" id="googleBtn">用 Google 帳號登入</button></div>
    ${DEMO ? '<p class="small muted" style="text-align:center">示範模式：按下後直接以管理員登入</p>' : ''}</div>`;
  $('#googleBtn').onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await S.db.loginGoogle(); } catch (ex) { console.error(ex); toast(LOGIN_ERRORS[ex.code] || authError(ex)); btn.disabled = false; }
  };
}
function noAccessView(el) {
  const { uid, email, googleId } = S.user;
  el.innerHTML = `<div class="wrap prose"><div class="page-head"><h1>沒有管理權限</h1></div>
    <p>目前登入：${esc(email)}</p>
    ${googleId ? `<p>如果這是管理員的 Google 帳號，請到 Firebase 主控台 → Firestore → <code>admins</code> 集合，設定下面這份文件，儲存後重新整理此頁。</p>
    <div class="card"><p>文件 ID：<code>${esc(uid)}</code></p><p>欄位 <code>google</code>（類型 string）：<code>${esc(googleId)}</code></p></div>`
    : '<p>後台只接受 Google 登入。請先按右上角登出，再用 Google 帳號登入。</p>'}</div>`;
}

async function adminView(el, t) {
  if (!S.user) return loginView(el);
  if (!S.user.isAdmin) return noAccessView(el);
  const current = pageGuard();
  /* 下單規則需要 config/site 存在：第一次進後台自動建立 */
  if (!(await S.db.getSite())) { await S.db.saveSite(siteForSave(S.site)); toast('已建立商店設定'); }
  await whenProducts(true);
  if (!current()) return;
  tab = t;

  el.innerHTML = `<div class="page-head wrap"><h1>管理後台</h1>${DEMO ? '<p class="small muted">示範模式：資料只存在這台電腦的瀏覽器</p>' : ''}</div>
    <div class="wrap" style="padding-bottom:70px">
      <div class="tabs">${TABS.map(([k, v]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div id="adminBody"></div></div>`;
  $$('[data-tab]', el).forEach((b) => b.onclick = () => go('#/' + b.dataset.tab));
  if (!unsub) unsub = S.db.watchAllOrders((list) => { orders = list; if (tab === 'orders' && $('#adminBody')) drawOrders(); });
  ({ orders: drawOrders, products: drawProducts, settings: drawSettings })[tab]();
}

/* ================================================================
   訂單
   ================================================================ */
const FILTERS = {
  todo: ['待處理', (o) => ['pending', 'reported', 'paid'].includes(o.status)],
  reported: ['待確認收款', (o) => o.status === 'reported'],
  pending: ['待付款', (o) => o.status === 'pending'],
  paid: ['待出貨', (o) => o.status === 'paid'],
  shipped: ['已出貨', (o) => o.status === 'shipped'],
  done: ['已完成', (o) => o.status === 'done'],
  cancelled: ['已取消', (o) => o.status === 'cancelled'],
  all: ['全部', () => true],
};
/* 台灣時區（UTC+8）的年月，例如 2026-12 */
const twMonth = (t) => { const d = new Date(new Date(t ?? NaN).getTime() + 8 * 36e5); return isNaN(d) ? '' : d.toISOString().slice(0, 7); };
function drawOrders() {
  const box = $('#adminBody'); if (!box) return;
  const month = twMonth(Date.now());
  const revenue = orders.filter((o) => ['paid', 'shipped', 'done'].includes(o.status) && twMonth(o.createdAt) === month).reduce((a, o) => a + o.total, 0);
  const cnt = (s) => orders.filter((o) => o.status === s).length;
  let list = orders.filter(FILTERS[filter][1]);
  if (keyword) list = list.filter((o) => `${o.no} ${o.customer.name} ${o.customer.phone} ${o.payReport?.last5 || ''}`.includes(keyword));
  list.sort((a, b) => b.no - a.no);
  box.innerHTML = `<div class="stat-row">
      <div class="stat"><b>${cnt('reported')}</b><span>待確認收款</span></div><div class="stat"><b>${cnt('paid')}</b><span>待出貨</span></div>
      <div class="stat"><b>${cnt('pending')}</b><span>待付款</span></div><div class="stat"><b>${money(revenue).replace(/^NT\$\s/, '')}</b><span>本月已收款營收</span></div></div>
    <div class="toolbar"><div class="filters" style="margin:0;justify-content:flex-start">${Object.entries(FILTERS).map(([k, [n]]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('')}</div>
      <input id="okw" type="search" placeholder="搜尋編號、姓名、電話、末五碼" value="${esc(keyword)}"></div>
    <div id="otable">${ordersTable(list, true)}</div>`;
  $$('[data-f]', box).forEach((b) => b.onclick = () => { filter = b.dataset.f; drawOrders(); });
  const kw = $('#okw'); kw.oninput = () => { keyword = kw.value.trim(); const pos = kw.selectionStart; drawOrders(); const n = $('#okw'); n.focus(); n.setSelectionRange(pos, pos); };
  $$('tr[data-oid]', box).forEach((tr) => tr.onclick = () => orderModal(tr.dataset.oid));
}

/* 以目前商品價格重算，抓出被竄改或價格已變動的訂單 */
function checkOrder(o) {
  const issues = [];
  let sub = 0;
  for (const i of o.items) {
    const p = S.products.find((x) => x.id === i.id);
    if (!p) issues.push(`「${i.name}」商品已不存在`);
    else if (Number(p.price) !== Number(i.price)) issues.push(`「${i.name}」單價 ${money(i.price)}，目前售價 ${money(p.price)}`);
    if (!(i.qty > 0)) issues.push(`「${i.name}」數量異常`);
    sub += Number(i.price) * Number(i.qty);
  }
  if (sub !== o.subtotal) issues.push(`小計應為 ${money(sub)}，訂單記載 ${money(o.subtotal)}`);
  const fee = shippingFee(o.subtotal, o.shipping.method);
  if (fee !== o.shippingFee) issues.push(`運費應為 ${money(fee)}，訂單記載 ${money(o.shippingFee)}`);
  if (o.subtotal + o.shippingFee !== o.total) issues.push('總額與小計＋運費不符');
  if (o.payReport && o.payReport.amount && o.payReport.amount !== o.total) issues.push(`顧客回報金額 ${money(o.payReport.amount)} 與應付 ${money(o.total)} 不同`);
  return issues;
}

function orderModal(id) {
  const o = orders.find((x) => x.id === id); if (!o) return;
  const issues = checkOrder(o);
  const r = o.payReport;
  const shipText = `${o.customer.name}\n${o.customer.phone}\n${SHIP[o.shipping.method]}｜${o.shipping.storeName} ${o.shipping.storeId}`;
  openModal(`<h2 style="font-size:20px">訂單 #${o.no}　<span class="status ${o.status}">${STATUS[o.status]}</span></h2>
    ${issues.length ? `<div class="notice warn" style="margin-bottom:14px"><b>金額檢查有異常，出貨前請確認：</b><br>${issues.map(esc).join('<br>')}</div>` : '<div class="notice ok" style="margin-bottom:14px">金額檢查正常</div>'}
    <div class="card" style="padding:18px">${orderItemsHTML(o)}</div>
    <dl class="kv" style="margin:16px 0">
      <dt>下單時間</dt><dd>${fmtDate(o.createdAt)}</dd><dt>付款方式</dt><dd>${PAY[o.payment]}</dd>
      <dt>購買人</dt><dd>${esc(o.customer.name)}　${esc(o.customer.phone)}<br>${esc(o.customer.email)}</dd>
      <dt>取貨</dt><dd>${SHIP[o.shipping.method]}<br>${esc(o.shipping.storeName)} ${esc(o.shipping.storeId)}</dd>
      ${o.note ? `<dt>顧客備註</dt><dd style="white-space:pre-line">${esc(o.note)}</dd>` : ''}
      <dt>會員</dt><dd>${o.userId ? '會員訂單' : '訪客訂單'}</dd>
      ${r ? `<dt>付款回報</dt><dd>${r.last5 ? `末五碼 <b>${esc(r.last5)}</b><br>` : ''}時間 ${esc(String(r.paidAt).replace('T', ' '))}<br>金額 ${money(r.amount)}${r.msg ? `<br>留言：${esc(r.msg)}` : ''}
        ${safeUrl(r.proofUrl) ? `<br><a class="link-btn" href="${esc(safeUrl(r.proofUrl))}" target="_blank" rel="noopener">查看付款截圖</a>` : ''}</dd>` : ''}
      ${o.trackingNo ? `<dt>配送編號</dt><dd>${esc(o.trackingNo)}</dd>` : ''}
      ${o.stockDeducted ? '<dt>庫存</dt><dd>已扣除</dd>' : ''}
    </dl>
    <div class="field"><label>內部備註（顧客看不到）</label><textarea id="adminNote" disabled placeholder="讀取中…"></textarea></div>
    ${o.status === 'paid' ? '<div class="field"><label>配送編號（寄件後填寫）</label><input id="trackNo" placeholder="交貨便／店到店寄件編號"></div>' : ''}
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${['pending', 'reported'].includes(o.status) ? '<button class="btn gold sm" data-act="paid">確認收款</button>' : ''}
      ${o.status === 'paid' ? '<button class="btn gold sm" data-act="shipped">標記已出貨</button>' : ''}
      ${o.status === 'shipped' ? '<button class="btn gold sm" data-act="done">標記已完成</button>' : ''}
      <button class="btn ghost sm" data-act="note">儲存備註</button>
      <button class="btn ghost sm" data-act="copy">複製寄件資料</button>
      ${o.status !== 'cancelled' && o.status !== 'done' ? '<button class="btn danger sm" data-act="cancel">取消訂單</button>' : ''}
      ${o.status === 'cancelled' ? '<button class="btn ghost sm" data-act="reopen">重新開啟</button>' : ''}
      <a class="btn ghost sm" href="./#/order/${esc(o.id)}" target="_blank" rel="noopener">顧客訂單頁</a></div>`);

  /* 備註另外讀取；讀到之前（或讀取失敗）不寫入，避免把原本的備註蓋掉 */
  const noteEl = $('#adminNote');
  S.db.getOrderNote(o.id).then((n) => { noteEl.value = n; noteEl.placeholder = ''; noteEl.disabled = false; })
    .catch(() => { noteEl.placeholder = '備註讀取失敗，請重新開啟訂單'; });

  $$('[data-act]', $('#modalCard')).forEach((b) => b.onclick = async () => {
    const act = b.dataset.act;
    const note = noteEl.disabled ? undefined : noteEl.value.trim();
    let short = [];
    try {
      if (act === 'copy') { await navigator.clipboard.writeText(shipText); toast('已複製寄件資料'); return; }
      if (act === 'note') { if (note === undefined) { toast('備註尚未讀取完成'); return; } await S.db.saveOrderNote(o.id, note); toast('已儲存備註'); return; }
      if (act === 'paid') {
        if (issues.length && !confirm('金額檢查有異常，仍要確認收款嗎？')) return;
        short = await S.db.settleOrder(o.id, -1, ['pending', 'reported'], { status: 'paid', paidConfirmedAt: new Date().toISOString() }, note);
      }
      if (act === 'shipped') await S.db.updateOrder(o.id, { status: 'shipped', trackingNo: $('#trackNo').value.trim(), shippedAt: new Date().toISOString() }, note);
      if (act === 'done') await S.db.updateOrder(o.id, { status: 'done' }, note);
      if (act === 'cancel') {
        const reason = prompt('取消原因（顧客會看到，可留空）：', o.status === 'pending' ? '逾期未付款' : '');
        if (reason === null) return;
        await S.db.settleOrder(o.id, +1, [o.status], { status: 'cancelled', cancelReason: reason.trim() }, note);
      }
      if (act === 'reopen') await S.db.updateOrder(o.id, { status: o.payReport ? 'reported' : 'pending', cancelReason: '' });
      const names = o.items.filter((i) => short.includes(i.id)).map((i) => i.name);
      toast(names.length ? `訂單已更新，但「${[...new Set(names)].join('」「')}」庫存不足` : '訂單已更新'); closeModal();
    } catch (e) { toast('更新失敗：' + authError(e)); }
  });
}

/* ================================================================
   商品
   ================================================================ */
function drawProducts() {
  const box = $('#adminBody');
  const list = [...S.products].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999));
  box.innerHTML = `<div class="toolbar"><span class="muted small">共 ${list.length} 件商品</span><button class="btn sm" id="newP">＋ 新增商品</button></div>
    <div class="table-wrap"><table class="table products"><thead><tr><th></th><th>商品</th><th>分類</th><th>價格</th><th>庫存</th><th>狀態</th><th></th></tr></thead><tbody>
    ${list.map((p) => `<tr><td><img src="${esc(safeUrl(p.images?.[0]) || 'images/placeholder.svg')}" alt=""></td><td>${esc(p.name)}${p.isNew ? ' <span class="status">NEW</span>' : ''}</td>
      <td>${esc(p.category || '')}</td><td>${money(p.price)}</td><td>${typeof p.stock === 'number' ? (p.stock <= 0 ? '<span class="warn-text">售完</span>' : p.stock) : '不限'}</td>
      <td>${p.active === false ? '<span class="status cancelled">下架</span>' : '<span class="status paid">上架中</span>'}</td>
      <td style="white-space:nowrap"><button class="link-btn" data-edit="${esc(p.id)}">編輯</button>　<button class="link-btn" data-del="${esc(p.id)}">刪除</button></td></tr>`).join('')}
    </tbody></table></div>`;
  $('#newP').onclick = () => productModal();
  $$('[data-edit]', box).forEach((b) => b.onclick = () => productModal(S.products.find((p) => p.id === b.dataset.edit)));
  $$('[data-del]', box).forEach((b) => b.onclick = async () => {
    const p = S.products.find((x) => x.id === b.dataset.del);
    if (!confirm(`確定要刪除「${p.name}」？刪除後無法復原（只想暫時不賣可以改成下架）。`)) return;
    await S.db.deleteProduct(p.id); toast('已刪除'); drawProducts();
  });
}

function productModal(p = {}) {
  const images = [...(p.images || [])];
  openModal(`<h2 style="font-size:20px">${p.id ? '編輯商品' : '新增商品'}</h2><form id="pForm">
    <div class="field"><label>商品名稱 *</label><input name="name" required value="${esc(p.name || '')}"></div>
    <div class="row"><div class="field"><label>分類</label><select name="category">${CONFIG.categories.map((c) => `<option ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>價格 (NT$) *</label><input name="price" type="number" min="1" required value="${p.price ?? ''}"></div></div>
    <div class="row"><div class="field"><label>庫存</label><input name="stock" type="number" min="0" value="${typeof p.stock === 'number' ? p.stock : ''}"><div class="hint">留空＝不限數量（適合接單製作）</div></div>
      <div class="field"><label>排序</label><input name="sort" type="number" value="${p.sort ?? ''}"><div class="hint">數字小的排前面</div></div></div>
    <div class="field"><label>款式選項</label><input name="options" value="${esc((p.options || []).join('、'))}" placeholder="例：耳針、耳夾"><div class="hint">用「、」或逗號分隔，沒有就留空</div></div>
    <div class="field"><label>商品描述</label><textarea name="description" rows="5">${esc(p.description || '')}</textarea></div>
    <div class="field"><label>商品圖片（第一張為封面）</label><div class="img-list" id="imgList"></div>
      <div style="display:flex;gap:8px"><input id="imgUrl" placeholder="貼上圖片網址，或 images/檔名.jpg" style="flex:1"><button type="button" class="btn ghost sm" id="addUrl">加入</button></div>
      ${S.db.storageEnabled ? '<div style="margin-top:8px"><input type="file" id="imgFile" accept="image/*" multiple></div>' : '<div class="hint">未啟用上傳：請把圖片放到 GitHub 的 images/ 資料夾，再填入路徑</div>'}</div>
    <label class="small" style="display:flex;gap:8px;margin-bottom:8px"><input type="checkbox" name="isNew" ${p.isNew ? 'checked' : ''}> 標示為新品</label>
    <label class="small" style="display:flex;gap:8px;margin-bottom:18px"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}> 上架中</label>
    <button class="btn block">儲存</button></form>`);
  const drawImgs = () => {
    $('#imgList').innerHTML = images.map((u, i) => `<div class="it"><img src="${esc(safeUrl(u))}" alt=""><button type="button" data-ri="${i}">×</button></div>`).join('');
    $$('[data-ri]').forEach((b) => b.onclick = () => { images.splice(b.dataset.ri, 1); drawImgs(); });
  };
  drawImgs();
  $('#addUrl').onclick = () => { const u = $('#imgUrl').value.trim(); if (!safeUrl(u)) return toast('網址格式不正確'); images.push(u); $('#imgUrl').value = ''; drawImgs(); };
  const fi = $('#imgFile');
  if (fi) fi.onchange = async () => {
    for (const file of fi.files) {
      try { toast('上傳中…'); images.push(await S.db.upload(file, `products/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.name.split('.').pop()}`)); drawImgs(); }
      catch (e) { toast('上傳失敗：' + authError(e)); }
    }
    toast('上傳完成'); fi.value = '';
  };
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    const data = {
      name: v.name.trim(), category: v.category, price: Math.round(Number(v.price)),
      stock: v.stock === '' ? null : Math.max(0, Math.round(Number(v.stock))),
      sort: v.sort === '' ? 999 : Number(v.sort),
      options: v.options.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
      description: v.description.trim(), images, isNew: !!v.isNew, active: !!v.active,
      createdAt: p.createdAt || new Date().toISOString(),
    };
    if (!data.name || !(data.price > 0)) return toast('請填寫名稱與價格');
    try { await S.db.saveProduct(p.id ? { ...data, id: p.id } : data); toast('已儲存'); closeModal(); drawProducts(); }
    catch (ex) { toast('儲存失敗：' + authError(ex)); }
  };
}

/* ================================================================
   商店設定
   ================================================================ */
function siteForSave(s) {
  return {
    announcement: s.announcement || '', heroText: s.heroText || '', heroImage: s.heroImage || '',
    aboutText: s.aboutText || '', aboutImage: s.aboutImage || '',
    freeShippingThreshold: Math.round(Number(s.freeShippingThreshold) || 0),
    shippingFees: { '711': Math.round(Number(s.shippingFees['711']) || 0), family: Math.round(Number(s.shippingFees.family) || 0) },
    bank: { bankName: s.bank.bankName || '', bankCode: s.bank.bankCode || '', account: s.bank.account || '', holder: s.bank.holder || '' },
    linePay: { qrImage: s.linePay.qrImage || '', link: s.linePay.link || '' },
    paymentDeadlineDays: Math.round(Number(s.paymentDeadlineDays) || 3),
  };
}
function drawSettings() {
  const s = S.site;
  const box = $('#adminBody');
  box.innerHTML = `<form id="sForm" style="max-width:720px">
    <div class="card" style="margin-bottom:18px"><h3 style="font-size:16px">運費</h3>
      <div class="row"><div class="field"><label>免運門檻 (NT$)</label><input name="freeShippingThreshold" type="number" min="0" value="${s.freeShippingThreshold}"></div>
        <div class="field"><label>付款期限（天）</label><input name="paymentDeadlineDays" type="number" min="1" value="${s.paymentDeadlineDays}"></div></div>
      <div class="row"><div class="field"><label>7-11 取貨運費</label><input name="fee711" type="number" min="0" value="${s.shippingFees['711']}"></div>
        <div class="field"><label>全家取貨運費</label><input name="feeFamily" type="number" min="0" value="${s.shippingFees.family}"></div></div></div>
    <div class="card" style="margin-bottom:18px"><h3 style="font-size:16px">銀行匯款</h3>
      <div class="row"><div class="field"><label>銀行名稱</label><input name="bankName" value="${esc(s.bank.bankName)}" placeholder="例：國泰世華"></div>
        <div class="field"><label>銀行代碼</label><input name="bankCode" value="${esc(s.bank.bankCode)}" placeholder="例：013"></div></div>
      <div class="row"><div class="field"><label>帳號</label><input name="account" value="${esc(s.bank.account)}"></div>
        <div class="field"><label>戶名（選填）</label><input name="holder" value="${esc(s.bank.holder)}"></div></div></div>
    <div class="card" style="margin-bottom:18px"><h3 style="font-size:16px">LINE Pay</h3>
      <div class="field"><label>收款碼圖片</label>${safeUrl(s.linePay.qrImage) ? `<img src="${esc(safeUrl(s.linePay.qrImage))}" style="width:140px;border-radius:8px;margin-bottom:8px" alt="">` : ''}
        <input name="qrImage" value="${esc(s.linePay.qrImage)}" placeholder="images/linepay-qr.png 或圖片網址">
        ${S.db.storageEnabled ? '<input type="file" id="qrFile" accept="image/*" style="margin-top:8px">' : ''}
        <div class="hint">LINE 錢包 → LINE Pay → 收款 → 儲存 QR Code 圖片</div></div>
      <div class="field"><label>收款連結（選填）</label><input name="link" value="${esc(s.linePay.link)}" placeholder="https://"></div></div>
    <div class="card" style="margin-bottom:18px"><h3 style="font-size:16px">網站內容</h3>
      <div class="field"><label>頂部公告</label><input name="announcement" value="${esc(s.announcement)}"></div>
      <div class="field"><label>首頁標語</label><input name="heroText" value="${esc(s.heroText || '')}" placeholder="${esc(CONFIG.brand.description)}"></div>
      <div class="field"><label>首頁主圖</label><input name="heroImage" value="${esc(s.heroImage || '')}" placeholder="images/hero.jpg"></div>
      <div class="field"><label>關於我們文字</label><textarea name="aboutText" rows="6">${esc(s.aboutText || '')}</textarea></div>
      <div class="field"><label>關於我們圖片</label><input name="aboutImage" value="${esc(s.aboutImage || '')}" placeholder="留空＝使用品牌 logo"></div></div>
    <button class="btn">儲存設定</button></form>`;
  const qf = $('#qrFile');
  if (qf) qf.onchange = async () => {
    try { toast('上傳中…'); $('[name=qrImage]').value = await S.db.upload(qf.files[0], `site/linepay-${Date.now()}.png`); toast('已上傳，記得按儲存'); }
    catch (e) { toast('上傳失敗：' + authError(e)); }
  };
  $('#sForm').onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    if (v.link && !/^https:\/\//.test(v.link)) return toast('LINE Pay 連結需以 https:// 開頭');
    const data = siteForSave({ ...v, shippingFees: { '711': v.fee711, family: v.feeFamily },
      bank: { bankName: v.bankName, bankCode: v.bankCode, account: v.account, holder: v.holder },
      linePay: { qrImage: v.qrImage.trim(), link: v.link.trim() } });
    try { await S.db.saveSite(data); await reloadSite(); toast('設定已儲存'); drawSettings(); }
    catch (ex) { toast('儲存失敗：' + authError(ex)); }
  };
}

/* ================================================================
   啟動
   ================================================================ */
for (const [k] of TABS) route(k, (el) => adminView(el, k));
route('home', (el) => adminView(el, 'orders'));
(async function boot() {
  if (!(await connect())) return;
  startRouter({ needSite: () => true });
  $('#logoutBtn').onclick = async () => { await S.db.logout(); toast('已登出'); };
  S.db.onAuth((u) => {
    S.user = u; $('#logoutBtn').hidden = !u;
    if (unsub) { unsub(); unsub = null; }
    orders = [];
    watchProducts(!!u?.isAdmin, (redraw) => { if (redraw && S.user?.isAdmin && tab === 'products' && $('#adminBody')) drawProducts(); });
    render();
  }, true);
})();
