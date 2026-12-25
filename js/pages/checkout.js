/* 前台：購物車、結帳、新訂單通知 */
import { CONFIG } from '../config.js';
import { $, $$, PAY, S, SHIP, authError, esc, go, money, pageGuard, route, shippingFee, toast, whenProducts } from '../core.js';
import { cart, rememberOrder } from '../local.js';
import { checkoutError, linesError, qtyByProduct } from '../logic.js';
import { linePayOn } from '../pay.js';
import { img0 } from './shop.js';

/* ================================================================
   購物車
   ================================================================ */
function freeBar(subtotal) {
  const th = Number(S.site.freeShippingThreshold); const pct = Math.min(100, (subtotal / th) * 100);
  return `<div class="free-bar">${subtotal >= th ? '已達免運門檻' : `再買 ${money(th - subtotal)} 即可免運`}<div class="bar"><i style="width:${pct}%"></i></div></div>`;
}
route('cart', async (el) => {
  const current = pageGuard(); await whenProducts(); if (!current()) return;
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
      const others = qtyByProduct(lines)[l.id] - l.qty;      // 同商品其他款式的數量，共用庫存
      const max = typeof l.p.stock === 'number' ? l.p.stock - others : 99;
      it.qty = Math.max(1, Math.min(max, it.qty + Number(b.dataset.d)));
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
  const current = pageGuard(); await whenProducts(); if (!current()) return;
  const lines = cart.lines();
  if (!lines.length) { go('#/cart'); return; }
  const member = S.user ? await S.db.getMember(S.user.uid).catch(() => ({})) : {};
  if (!current()) return;
  const d = member.defaults || {};
  const st = { ship: d.ship || '', pay: '' };

  el.innerHTML = `<div class="page-head wrap"><h1>結帳</h1></div><form class="wrap two-col" id="ckForm" novalidate>
    <div>
      ${S.user ? '' : `<div class="notice" style="margin-bottom:26px">以訪客身分結帳。<a href="#/account" class="link-btn">登入會員</a>可查詢歷史訂單、自動帶入收件資料。</div>`}
      <div class="fsec"><h3><span class="n">1</span>購買人資料</h3>
        <div class="row"><div class="field"><label>姓名 *</label><input name="name" required value="${esc(d.name || member.name || '')}"></div>
        <div class="field"><label>手機 *</label><input name="phone" type="tel" inputmode="numeric" placeholder="09xxxxxxxx" required value="${esc(d.phone || '')}"></div></div>
        <div class="field"><label>Email *</label><input name="email" type="email" required value="${esc(d.email || S.user?.email || '')}"><div class="hint">訂單有問題時，我們會用這個 Email 聯絡你</div></div></div>

      <div class="fsec" id="shipping"><h3><span class="n">2</span>取貨方式</h3>
        ${Object.entries(SHIP).map(([k, v]) => `<label class="choice" data-ship="${k}"><input type="radio" name="ship" value="${k}">
          <div><b>${v}</b><div class="desc">運費 ${money(S.site.shippingFees[k])}，滿 ${money(S.site.freeShippingThreshold)} 免運</div></div></label>`).join('')}
        <div id="storeFields" hidden>
          <div class="row"><div class="field"><label>取貨門市名稱 *</label><input name="storeName" placeholder="例：信義門市" value="${esc(d.storeName || '')}"></div>
          <div class="field"><label>門市店號</label><input name="storeId" inputmode="numeric" placeholder="例：123456" value="${esc(d.storeId || '')}"></div></div>
          <div class="hint" style="margin-top:-8px;margin-bottom:12px">取件人姓名需與證件相同。不確定門市？<a id="finder" target="_blank" rel="noopener" class="link-btn">查詢門市</a></div></div></div>

      <div class="fsec"><h3><span class="n">3</span>付款方式</h3>
        <label class="choice" data-pay="bank"><input type="radio" name="pay" value="bank"><div><b>銀行匯款／ATM 轉帳</b><div class="desc">下單後顯示匯款帳號，請於 ${S.site.paymentDeadlineDays} 天內完成付款並回報末五碼</div></div></label>
        ${linePayOn() ? '<label class="choice" data-pay="linepay"><input type="radio" name="pay" value="linepay"><div><b>LINE Pay</b><div class="desc">下單後顯示 LINE Pay 收款碼，掃碼付款後回報</div></div></label>' : ''}</div>

      <div class="fsec"><h3><span class="n">4</span>備註</h3>
        <div class="field"><textarea name="note" placeholder="客製需求、送禮包裝等（選填）"></textarea></div>
        ${S.user ? '<label class="small" style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input type="checkbox" name="saveDefaults" checked> 記住這次的收件資料</label>' : ''}
        <label class="small" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="agree" style="margin-top:6px"> <span>我已閱讀並同意<a href="#/guide" target="_blank" class="link-btn">購物說明</a>與<a href="#/privacy" target="_blank" class="link-btn">隱私權政策</a></span></label></div>
    </div>
    <div class="card summary"><h3>訂單內容</h3>
      <div class="mini-items">${lines.map((l) => `<div><span>${esc(l.p.name)}${l.option ? `（${esc(l.option)}）` : ''} <span class="nowrap">× ${l.qty}</span></span><span>${money(l.sum)}</span></div>`).join('')}</div>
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
    const now = cart.lines();       // 以最新價格與庫存再確認一次
    const err = checkoutError(v, st) || linesError(now);
    if (err) { toast(err); return; }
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
      notifyShop({ ...order, id, no });
      go('#/order/' + id + '/new');
    } catch (ex) {
      console.error(ex); toast('下單失敗：' + authError(ex)); btn.disabled = false; btn.textContent = '確認下單';
    }
  };
});

/* 新訂單 Email 通知（EmailJS，有設定才寄）。寄信失敗不影響下單。
   金鑰是公開的，任何人都能拿去觸發寄信，所以只寄給店家：收件人固定寫在 EmailJS 的範本裡，不可由網頁決定。
   不傳客人的姓名、電話、Email 和備註（個資不交給 EmailJS），也不傳連結（避免假通知夾帶釣魚網址） */
async function notifyShop(o) {
  const { publicKey, serviceId, templateId } = CONFIG.emailjs;
  if (!publicKey || !serviceId || !templateId) return;
  try {
    const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({
        service_id: serviceId, template_id: templateId, user_id: publicKey,
        template_params: {
          order_no: o.no,
          items: o.items.map((i) => `${i.name}${i.option ? `（${i.option}）` : ''} × ${i.qty}　${money(i.price * i.qty)}`).join('\n'),
          shipping: `${SHIP[o.shipping.method]}　${o.shipping.storeName} ${o.shipping.storeId}`.trim(), payment: PAY[o.payment],
          total: money(o.total),
        },
      }),
    });
    if (!r.ok) console.warn('Email 通知失敗', r.status);
  } catch (e) { console.warn('Email 通知失敗', e); }
}
