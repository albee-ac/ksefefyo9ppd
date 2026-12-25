/* 前台：訂單頁、付款資訊、回報付款 */
import { CONFIG } from '../config.js';
import { $, PAY, S, SHIP, STATUS, authError, esc, fmtDate, money, orderItemsHTML, pageGuard, render, route, safeUrl, toast } from '../core.js';

/* ================================================================
   訂單頁（付款資訊＋回報付款）
   ================================================================ */
function payInfoHTML(o) {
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
    ${/^https:/i.test(lp.link || '') && safeUrl(lp.link) ? `<a class="btn gold sm" href="${esc(safeUrl(lp.link))}" target="_blank" rel="noopener">開啟 LINE Pay 付款</a>` : ''}
    <p class="small muted" style="margin-bottom:0">用 LINE 掃描 QR Code，輸入金額 ${money(o.total)} 完成付款</p></div>`;
}
const TRACK = { '711': 'https://eservice.7-11.com.tw/e-tracking/search.aspx', family: 'https://fmec.famiport.com.tw/FP_Entrance/QueryBox' };

route('order', async (el, id, fresh) => {
  const current = pageGuard();
  el.innerHTML = '<div class="loading">讀取訂單中…</div>';
  const o = await S.db.getOrder(id);
  if (!current()) return;
  if (!o) { el.innerHTML = '<div class="empty">找不到這筆訂單</div>'; return; }
  const flow = ['pending', 'reported', 'paid', 'shipped', 'done'];
  const at = flow.indexOf(o.status);
  const due = new Date(new Date(o.createdAt).getTime() + S.site.paymentDeadlineDays * 864e5);
  el.innerHTML = `<div class="wrap order-box">
    <div class="page-head" style="padding-bottom:0">${fresh ? '<div class="en muted" style="font-size:14px">THANK YOU</div><h1>訂單已成立</h1>' : '<h1>訂單資訊</h1>'}
      <p>訂單編號 <b>#${o.no}</b>　<span class="status ${o.status}">${STATUS[o.status]}</span></p></div>
    ${o.status !== 'cancelled' ? `<div class="steps">${['下單', '通知付款', '確認收款', '已出貨', '完成'].map((t, i) => `<div class="${i <= at ? 'on' : ''}">${t}</div>`).join('')}</div>` : ''}
    ${fresh ? `<div class="notice ok" style="margin-bottom:16px">請把這個頁面加入書籤，之後可隨時回來查看進度。</div>` : ''}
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
      const report = { last5: v.last5 || '', paidAt: v.paidAt, amount: Math.min(1e7, Math.max(0, Math.round(Number(v.amount) || 0))), msg: (v.msg || '').slice(0, 300), at: new Date().toISOString(), proofUrl: '' };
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
