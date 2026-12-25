/* 前台：購物說明、關於、隱私權政策 */
import { CONFIG } from '../config.js';
import { S, esc, money, route, safeUrl } from '../core.js';
import { linePayOn } from '../pay.js';

/* ================================================================
   靜態頁
   ================================================================ */
route('guide', (el) => {
  const s = S.site;
  el.innerHTML = `<div class="page-head wrap"><h1>購物說明</h1></div><div class="wrap prose">
  <h2 id="order">訂購流程</h2><ol><li>將商品加入購物車，填寫取件資料並選擇付款方式。</li><li>下單後依頁面指示完成付款，並在訂單頁「回報付款」。</li>
    <li>確認收款後，約 3–5 個工作天出貨（客製商品依個別說明）。</li><li>商品到店後會收到簡訊通知，請於 7 天內取貨。</li></ol>
  <h2 id="payment">付款方式</h2><ul><li><b>銀行匯款／ATM 轉帳</b>：下單後顯示匯款帳號，付款後回報帳號末五碼。</li>${linePayOn() ? '<li><b>LINE Pay</b>：下單後顯示 LINE Pay 收款碼，掃碼付款後回報。</li>' : ''}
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
  <h2>資料提供對象</h2><ul><li>物流：統一超商（7-ELEVEN）、全家便利商店，用於超商取貨。</li><li>系統服務：Google Firebase（資料儲存與會員登入）、Google reCAPTCHA（防止機器人濫用，本網站受 reCAPTCHA 保護）。</li></ul>
  <h2>你的權利</h2><p>你可以隨時私訊本店查詢、更正或要求刪除你的個人資料。</p>
  <h2>Cookie 與本機儲存</h2><p>本網站使用瀏覽器本機儲存空間保存購物車內容與登入狀態，不用於廣告追蹤。</p></div>`;
});
