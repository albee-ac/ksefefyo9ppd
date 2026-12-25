/* 全流程測試：用真的 Chrome 走一遍下單、付款、出貨、會員、後台。
   使用示範模式，不會碰到正式資料，也不會寄信。執行：node tests/e2e.mjs（需要 Node 22 以上和 Chrome） */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.SITE_DIR || path.dirname(path.dirname(fileURLToPath(import.meta.url))));   // SITE_DIR：改測另一個資料夾
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
/* 後台檔名不寫在這裡：根目錄除了 index.html 以外的那個網頁就是後台 */
const ADMIN = (await readdir(ROOT)).find((f) => f.endsWith('.html') && f !== 'index.html');

const server = createServer(async (req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(ROOT + path.sep)) return res.writeHead(403).end();
  try {
    let body = await readFile(p);
    if (p.endsWith('config.js')) body = body.toString().replace(/apiKey: '[^']*'/, "apiKey: ''");   // 示範模式
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

/* ---------- 控制 Chrome ---------- */
const profile = await mkdtemp(path.join(tmpdir(), 'zvon-e2e-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
process.on('exit', () => chrome.kill());
const wsUrl = await new Promise((ok, no) => {
  let out = ''; const t = setTimeout(() => no(new Error('Chrome 沒有啟動\n' + out)), 20000);
  chrome.stderr.on('data', (d) => { out += d; const m = out.match(/ws:\/\/\S+/); if (m) { clearTimeout(t); ok(m[0]); } });
});
const ws = new WebSocket(wsUrl); await new Promise((r) => { ws.onopen = r; });
let seq = 0; const waiting = new Map(), problems = [], mails = [];
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); return m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
  const p = m.params;
  if (m.method === 'Runtime.exceptionThrown') problems.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') problems.push(p.args.map((a) => a.value || a.description).join(' '));
  if (m.method === 'Log.entryAdded' && p.entry.source === 'security') problems.push(p.entry.text);
  if (m.method === 'Fetch.requestPaused') {   // 不連外網：寄信要求只記錄，其他一律回空白
    if (p.request.url.includes('emailjs.com') && p.request.method === 'POST') mails.push(JSON.parse(p.request.postData));
    send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: '' }, m.sessionId).catch(() => {});
  }
};
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const tab = (method, params) => send(method, params, sessionId);
for (const d of ['Page', 'Runtime', 'Log']) await tab(d + '.enable');
await tab('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
await tab('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.confirm = () => true; window.prompt = () => '測試取消';
  window.$ = (s) => document.querySelector(s); window.$$ = (s) => [...document.querySelectorAll(s)];
  window.until = async (f, what) => { for (let i = 0; i < 200; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } throw new Error('等不到：' + (what || f)); };
  window.h1 = (t) => until(() => $('#app h1')?.textContent === t, '標題 ' + t);
  window.toastIs = (t) => until(() => $('#toast').textContent.includes(t), '提示 ' + t + '，目前是 ' + $('#toast').textContent);
  window.clearToast = () => { $('#toast').textContent = ''; };
  window.go = (h) => { location.hash = h; };
  window.core = () => import(new URL('js/core.js', location.href));` });
const run = async (fn, ...args) => {
  const r = await tab('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).split('\n')[0]);
  return r.result.value;
};
const open = async (file) => {
  await tab('Page.navigate', { url: 'about:blank' });
  await tab('Page.navigate', { url: BASE + file });
  for (let i = 0; i < 100; i++) { if (await run(() => document.readyState === 'complete' && !!document.querySelector('#app h1')).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(file + ' 載入失敗：' + problems.join('\n'));
};
const size = (width, height, mobile) => tab('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });

let passed = 0; const failed = [];
const eq = (a, b, what = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what} 預期 ${JSON.stringify(b)}，實際 ${JSON.stringify(a)}`); };
async function test(name, fn) {
  problems.length = 0;
  try { await fn(); if (problems.length) throw new Error('頁面有錯誤：' + problems.join(' | ')); passed++; console.log('  OK  ', name); }
  catch (e) { failed.push(name); console.log('  FAIL', name, '\n      ', e.message); }
}

/* ---------- 測試 ---------- */
let orderId;
await size(1280, 900, false);
try {
  await open('index.html');
  await test('首頁顯示商品，商品頁換標題、離開後還原', async () => {
    const base = await run(() => document.title);
    await run(async () => { await until(() => $$('.pcard').length > 3); $('.pcard').click(); await until(() => $('#addBtn')); });
    if (!(await run(() => document.title.startsWith($('#app h1').textContent)))) throw new Error('商品頁標題沒有換');
    await run(async () => { go('#/shop'); await h1('所有商品'); });
    eq(await run(() => document.title), base, '離開商品頁的標題');
  });
  await test('加入購物車，結帳欄位沒填會擋下', async () => {
    await run(async () => {
      const { S } = await core(); const p = S.products.find((x) => x.options?.length && x.stock > 3);
      go('#/p/' + p.id); await until(() => $('#addBtn') && $('#app h1').textContent === p.name);
      $('#qp').click(); $('#addBtn').click(); await toastIs('已加入購物車'); await until(() => $('#cartCount').textContent === '2');
      go('#/checkout'); await h1('結帳'); clearToast(); $('#submitBtn').click(); await toastIs('請填寫姓名');
    });
  });
  await test('下單成功，只寄一封通知給店家，且不含客人個資', async () => {
    orderId = await run(async () => {
      const f = $('#ckForm').elements; f.name.value = '王小明'; f.phone.value = '0912-345-678'; f.email.value = 'guest@example.com';
      $('[data-ship="711"]').click(); f.storeName.value = '信義門市'; f.note.value = '請包裝'; $('[data-pay=bank]').click(); f.agree.checked = true;
      $('#submitBtn').click(); await h1('訂單已成立'); return location.hash.split('/')[2];
    });
    await run(() => until(() => $('#cartCount').hidden, '購物車清空'));
    eq(mails.length, 1, '寄信次數');
    eq(Object.keys(mails[0].template_params).sort(), ['items', 'order_no', 'payment', 'shipping', 'total'], '寄信欄位');
    if (/王小明|0912|guest@|請包裝/.test(JSON.stringify(mails[0]))) throw new Error('通知信含有客人個資');
  });
  await test('顧客回報付款', () => run(async () => {
    const f = $('#repForm').elements; clearToast(); f.last5.value = '12'; $('#repBtn').click(); await toastIs('5 位數');
    f.last5.value = '12345'; $('#repBtn').click(); await until(() => $('.status.reported'), '狀態變成已通知付款');
  }));
  await test('超過 6 種商品會擋下', () => run(async () => {
    const { S } = await core(); const seven = S.products.filter((p) => p.stock !== 0).slice(0, 7);
    for (const p of seven) { go('#/p/' + p.id); await until(() => $('#addBtn') && $('#app h1').textContent === p.name); clearToast(); $('#addBtn').click(); await toastIs('已加入'); }
    go('#/checkout'); await h1('結帳'); const f = $('#ckForm').elements;
    f.name.value = '王'; f.phone.value = '0912345678'; f.email.value = 'a@b.co'; $('[data-ship=family]').click(); f.storeName.value = '門市'; $('[data-pay=bank]').click(); f.agree.checked = true;
    clearToast(); $('#submitBtn').click(); await toastIs('最多 6 種');
    go('#/cart'); await h1('購物車'); $('.rm').click(); await until(() => $$('.line-item').length === 6);
    go('#/checkout'); await h1('結帳'); const g = $('#ckForm').elements;
    g.name.value = '王'; g.phone.value = '0912345678'; g.email.value = 'a@b.co'; $('[data-ship=family]').click(); g.storeName.value = '門市'; $('[data-pay=bank]').click(); g.agree.checked = true;
    $('#submitBtn').click(); await h1('訂單已成立');
  }));
  await test('會員：密碼少於 8 碼擋下，註冊後看得到訂單，登出後清空', () => run(async () => {
    go('#/account'); await h1('會員登入'); $('[data-m=register]').click(); await h1('加入會員');
    const f = $('#authForm'); f.elements.name.value = '小美'; f.elements.email.value = 'm@example.com'; f.elements.pwd.value = '1234567';
    clearToast(); f.noValidate = true; f.requestSubmit(); await toastIs('至少需要 8');
    f.elements.pwd.value = '12345678'; f.requestSubmit(); await h1('會員中心'); await until(() => $$('tr[data-oid]').length === 2, '兩筆訂單');
    $('#logoutBtn').click(); await until(() => $('.hero')); go('#/account'); await h1('會員登入'); if ($('#localOrders')) throw new Error('登出後還看得到訂單');
  }));

  await test('會員用 Google 登入，只出現在登入頁', () => run(async () => {
    go('#/account'); await h1('會員登入'); $('[data-m=register]').click(); await h1('加入會員'); if ($('#googleLogin')) throw new Error('註冊頁不該有 Google 按鈕');
    $('[data-m=login]').click(); await h1('會員登入'); $('#googleLogin').click(); await h1('會員中心');
    if (!$('#app').textContent.includes('Google 示範會員')) throw new Error('沒有會員姓名'); $('#logoutBtn').click(); await until(() => $('.hero'));
  }));

  await open(ADMIN);
  await test('後台登入，看到待確認收款的訂單', () => run(async () => {
    $('#googleBtn').click(); await h1('管理後台'); await until(() => $$('tr[data-oid]').length === 2);
    const n = $$('.stat b').map((b) => b.textContent); if (n[0] !== '1' || n[2] !== '1') throw new Error('統計數字錯誤 ' + n);
  }));
  await test('確認收款扣庫存，取消補回庫存', () => run(async (id) => {
    const { S } = await core(); const item = (await S.db.getOrder(id)).items[0]; const stock = () => S.products.find((p) => p.id === item.id).stock; const before = stock();
    const act = async (a, status) => { $(`tr[data-oid="${id}"]`).click(); await until(() => !$('#adminNote').disabled); $(`[data-act=${a}]`).click(); await until(async () => (await S.db.getOrder(id)).status === status, status); await until(() => $('#modal').hidden); };
    $('[data-f=all]').click(); await act('paid', 'paid'); if (stock() !== before - item.qty) throw new Error('沒有正確扣庫存');
    if (Number($$('.stat b')[3].textContent.replace(/,/g, '')) !== (await S.db.getOrder(id)).total) throw new Error('本月營收錯誤：' + $$('.stat b')[3].textContent);
    await act('cancel', 'cancelled'); if (stock() !== before) throw new Error('沒有補回庫存');
    await act('reopen', 'reported'); await act('paid', 'paid'); await act('shipped', 'shipped'); await act('done', 'done');
  }, orderId));
  await test('內部備註不會出現在顧客看得到的訂單裡', () => run(async (id) => {
    const { S } = await core(); $(`tr[data-oid="${id}"]`).click(); await until(() => !$('#adminNote').disabled); $('#adminNote').value = '機密備註'; clearToast(); $('[data-act=note]').click(); await toastIs('已儲存備註');
    if (JSON.stringify(await S.db.getOrder(id)).includes('機密備註')) throw new Error('備註外洩'); $('.modal-close').click();
  }, orderId));
  await test('訂單分批讀取：先顯示未結束與本月的，按按鈕才載入更早的', async () => {
    await run(async (id) => {
      const { S } = await core(); const o = await S.db.getOrder(id); const all = JSON.parse(localStorage.getItem('zvon_demo_orders'));
      const old = (i, status) => ({ ...o, id: 'old' + i, no: 100 + i, status, createdAt: new Date(Date.UTC(2020, 0, 1) + i * 36e5).toISOString() });
      for (let i = 0; i < 60; i++) all.push(old(i, i === 0 ? 'paid' : 'done'));
      localStorage.setItem('zvon_demo_orders', JSON.stringify(all));
    }, orderId);
    await open(ADMIN);
    await run(async () => {
      const rows = () => $$('tr[data-oid]').length; await until(() => $('[data-f=all]')); $('[data-f=all]').click();
      await until(() => rows() === 3, '3 筆'); $('#olderBtn').click(); await until(() => rows() === 53, '53 筆');
      $('#olderBtn').click(); await until(() => rows() === 62 && !$('#olderBtn'), '62 筆且按鈕消失');
      const all = JSON.parse(localStorage.getItem('zvon_demo_orders')).filter((o) => !o.id.startsWith('old'));
      localStorage.setItem('zvon_demo_orders', JSON.stringify(all));
    });
  });
  await test('新增下架商品、修改運費', () => run(async () => {
    go('#/products'); await until(() => $('#newP')); $('#newP').click(); const f = $('#pForm').elements;
    f.name.value = '隱藏商品'; f.price.value = 100; f.active.checked = false; $('#pForm').requestSubmit(); await until(() => $('#adminBody').textContent.includes('隱藏商品'));
    go('#/settings'); await until(() => $('#sForm')); $('#sForm').elements.fee711.value = 75; clearToast(); $('#sForm').requestSubmit(); await toastIs('設定已儲存');
  }));

  for (const [name, field, value, on] of [['沒設定 LINE Pay，官網自動隱藏', 'link', '', false], ['只填連結就會顯示', 'link', 'https://pay.example.com/x', true], ['只填收款碼就會顯示', 'qrImage', 'images/logo.png', true]]) {
    await open(ADMIN);
    await run(async (k, v) => {
      go('#/settings'); await until(() => $('#sForm')); const f = $('#sForm').elements; f.link.value = ''; f.qrImage.value = ''; f[k].value = v;
      clearToast(); $('#sForm').requestSubmit(); await toastIs('設定已儲存');
    }, field, value);
    await open('index.html');
    await test(name, () => run(async (want) => {
      const { S } = await core(); await until(() => S.productsReady); const p = S.products.find((x) => x.stock !== 0 && x.active !== false);
      localStorage.setItem('zvon_cart', JSON.stringify([{ id: p.id, option: p.options?.[0] || '', qty: 1 }]));
      for (const [h, t] of [['#/', ''], ['#/p/' + p.id, p.name], ['#/guide', '購物說明'], ['#/checkout', '結帳']]) {
        go(h); await (t ? h1(t) : until(() => $('.hero')));
        if ($('#app').textContent.includes('LINE Pay') !== want) throw new Error(`${h} ${want ? '沒有顯示' : '還看得到'} LINE Pay`);
        if (!$('#app').textContent.includes('銀行匯款')) throw new Error(h + ' 沒有銀行匯款');
      }
      localStorage.removeItem('zvon_cart');
    }, on));
  }

  await open('index.html#/shop');
  await test('前台看不到下架商品，運費已更新', () => run(async () => {
    await until(() => $$('.pcard').length); if ($('#app').textContent.includes('隱藏商品')) throw new Error('看得到下架商品');
    const { S, shippingFee } = await core(); if (shippingFee(1, '711') !== 75) throw new Error('運費沒有更新 ' + S.site.shippingFees['711']);
  }));

  const PAGES = ['#/', '#/shop', '#/p/demo1', '#/cart', '#/checkout', '#/order/' + orderId, '#/account', '#/guide', '#/about', '#/privacy'];
  for (const w of [375, 320]) {
    await size(w, 800, true); await open('index.html');
    await test(`手機寬度 ${w}：前台每一頁都沒有超出畫面`, () => run(async (pages) => {
      const { S } = await core(); localStorage.setItem('zvon_cart', JSON.stringify(S.products.slice(0, 2).map((p) => ({ id: p.id, option: p.options?.[0] || '', qty: 1 }))));
      for (const h of pages) { go(h); await new Promise((r) => setTimeout(r, 250)); const over = document.documentElement.scrollWidth - document.documentElement.clientWidth; if (over > 0) throw new Error(`${h} 超出 ${over}px`); if ($('#app').textContent.includes('載入失敗')) throw new Error(h + ' 載入失敗'); }
    }, PAGES));
  }
  await size(375, 800, true); await open(ADMIN);
  await test('手機寬度 375：後台訂單與商品不用左右滑', () => run(async () => {
    for (const h of ['#/orders', '#/products']) { go(h); await new Promise((r) => setTimeout(r, 300)); $('[data-f=all]')?.click(); const t = $('.table-wrap'); if (t.scrollWidth > t.clientWidth) throw new Error(`${h} 表格超出 ${t.scrollWidth - t.clientWidth}px`); }
  }));
} catch (e) { failed.push('測試中斷'); console.log(e); }

console.log(`\n通過 ${passed}，失敗 ${failed.length}`);
await send('Browser.close').catch(() => {});
await new Promise((r) => { if (chrome.exitCode !== null) r(); else chrome.on('exit', r); });
server.close(); await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
process.exit(failed.length ? 1 : 0);
