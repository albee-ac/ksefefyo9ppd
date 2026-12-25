/* 前台：會員登入、註冊、我的訂單 */
import { CONFIG } from '../config.js';
import { $, $$, S, authError, esc, go, ordersTable, pageGuard, route, toast } from '../core.js';
import { DEMO } from '../db.js';
import { forgetOrders, myLocalOrders } from '../local.js';
import { PWD_MIN } from '../logic.js';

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
  el.innerHTML = `<div class="page-head wrap"><h1>會員中心</h1><p class="muted small">${esc(m.name || '')} ${esc(S.user.email)}</p></div>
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

function authView(el, mode = 'login') {
  const local = myLocalOrders();
  el.innerHTML = `<div class="page-head wrap"><h1>${mode === 'login' ? '會員登入' : mode === 'register' ? '加入會員' : '忘記密碼'}</h1></div>
  <div class="wrap auth-box"><div class="card"><form id="authForm">
    ${mode === 'register' ? '<div class="field"><label>姓名</label><input name="name" required></div>' : ''}
    <div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" required></div>
    ${mode !== 'reset' ? `<div class="field"><label>密碼</label><input name="pwd" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required${mode === 'register' ? ` minlength="${PWD_MIN}"` : ''}>${mode === 'register' ? `<div class="hint">至少 ${PWD_MIN} 個字元</div>` : ''}</div>` : ''}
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
