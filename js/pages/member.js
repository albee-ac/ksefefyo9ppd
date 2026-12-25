/* 前台：會員登入、註冊、我的訂單 */
import { CONFIG } from '../config.js';
import { $, $$, S, authError, esc, go, ordersTable, pageGuard, route, toast } from '../core.js';
import { DEMO } from '../db.js';
import { forgetOrders, myLocalOrders } from '../local.js';
import { PWD_MIN, inAppBrowser } from '../logic.js';

/* ================================================================
   會員
   ================================================================ */
route('account', async (el) => {
  if (!S.user) return authView(el);
  const current = pageGuard();
  const m = await S.db.getMember(S.user.uid).catch(() => ({}));
  const [mine, local] = await Promise.all([
    S.db.myOrders(S.user.uid).catch(() => []),
    Promise.all(myLocalOrders().map((id) => S.db.getOrder(id).catch(() => null))),
  ]);
  if (!current()) return;
  const seen = new Set(mine.map((o) => o.id));
  const all = [...mine, ...local.filter((o) => o && !seen.has(o.id))].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  el.innerHTML = `<div class="page-head wrap"><h1>會員中心</h1><p class="muted small">${esc(m.name || S.user.name || '')} ${esc(S.user.email)}</p></div>
  <div class="wrap" style="max-width:860px;padding-bottom:70px">
    <h3>我的訂單</h3>${ordersTable(all)}
    <div style="margin-top:36px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn ghost sm" id="logoutBtn">登出</button></div>
    <p class="small muted" style="margin-top:30px">會員 ID：<code>${esc(S.user.uid)}</code>（設定管理員時會用到）</p></div>`;
  $('#logoutBtn').onclick = async () => { await S.db.logout(); forgetOrders(); toast('已登出'); go('#/'); };
});
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-oid]');
  if (tr) go('#/order/' + tr.dataset.oid);
});

const GOOGLE_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

function authView(el, mode = 'login') {
  const local = myLocalOrders();
  const google = mode === 'login' && !inAppBrowser(navigator.userAgent);
  el.innerHTML = `<div class="page-head wrap"><h1>${mode === 'login' ? '會員登入' : mode === 'register' ? '加入會員' : '忘記密碼'}</h1></div>
  <div class="wrap auth-box"><div class="card"><form id="authForm">
    ${mode === 'register' ? '<div class="field"><label>姓名</label><input name="name" required></div>' : ''}
    <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" required></div>
    ${mode !== 'reset' ? `<div class="field"><label>密碼</label><input name="pwd" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required${mode === 'register' ? ` minlength="${PWD_MIN}"` : ''}>${mode === 'register' ? `<div class="hint">至少 ${PWD_MIN} 個字元</div>` : ''}</div>` : ''}
    <button class="btn block">${mode === 'login' ? '登入' : mode === 'register' ? '註冊' : '寄送重設密碼信'}</button></form>
    <p class="small" style="text-align:center;margin:16px 0 0">
      ${mode === 'login' ? '<button class="link-btn" data-m="register">加入會員</button>　|　<button class="link-btn" data-m="reset">忘記密碼</button>' : '<button class="link-btn" data-m="login">回到登入</button>'}</p>
    ${google ? `<div class="or">或</div><button class="social" id="googleLogin">${GOOGLE_LOGO}使用 Google 登入</button>` : ''}</div>
    ${DEMO && mode === 'login' ? `<p class="small muted" style="text-align:center">示範模式管理員：${esc(CONFIG.demoAdmin.email)} / ${esc(CONFIG.demoAdmin.password)}</p>` : ''}
    ${local.length ? `<div style="margin-top:30px"><h3 style="font-size:16px">這台裝置的訂單</h3><div id="localOrders" class="muted small">讀取中…</div></div>` : ''}</div>`;
  $$('[data-m]', el).forEach((b) => b.onclick = () => authView(el, b.dataset.m));
  if (google) {
    S.db.prepareGoogle();
    $('#googleLogin').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try { await S.db.loginGoogleMember(); toast('登入成功'); } catch (ex) { console.warn(ex); toast(authError(ex)); btn.disabled = false; }
    };
  }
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
