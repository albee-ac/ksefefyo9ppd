/* 資料層：示範模式（資料存在瀏覽器 localStorage）。介面要和 db-firebase.js 一致 */
import { CONFIG } from './config.js';
import { demoProducts } from './demo-data.js';
import { OLDER_PAGE, OPEN_STATUS, PWD_MIN, STATE_CHANGED, stockPlan, twMonthStart } from './logic.js';

export function createDemoDB() {
  const K = 'zvon_demo_';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(K + k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(K + k, JSON.stringify(v));
  const rid = () => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(36).padStart(2, '0')).join('');
  const now = () => new Date().toISOString();
  const listeners = { products: new Set(), orders: new Set(), auth: new Set() };
  const emit = (k, v) => listeners[k].forEach((cb) => cb(v));

  if (!localStorage.getItem(K + 'products')) save('products', demoProducts());
  const users = () => load('users', { [CONFIG.demoAdmin.email]: { uid: 'demo-admin', pwd: CONFIG.demoAdmin.password, admin: true } });
  const toUser = (email) => { const u = users()[email]; return u && { uid: u.uid, email, isAdmin: !!u.admin }; };
  const current = () => { const e = load('session', null); return e ? toUser(e) : null; };
  const products = () => load('products', []);
  const orders = () => load('orders', []);
  const fail = (code, message) => { const e = new Error(message); e.code = code; throw e; };

  return {
    onAuth(cb) { listeners.auth.add(cb); setTimeout(() => cb(current())); return () => listeners.auth.delete(cb); },
    async register(email, pwd, name) {
      const all = users();
      if (all[email]) fail('auth/email-already-in-use');
      if (pwd.length < PWD_MIN) fail('auth/weak-password');
      all[email] = { uid: 'u-' + rid(), pwd }; save('users', all);
      save('member_' + all[email].uid, { name, email });
      save('session', email); emit('auth', current());
    },
    async login(email, pwd) {
      const u = users()[email];
      if (!u || u.pwd !== pwd) fail('auth/invalid-credential');
      save('session', email); emit('auth', current());
    },
    async loginGoogle() { save('session', CONFIG.demoAdmin.email); emit('auth', current()); },   // 示範模式直接以管理員登入
    prepareGoogle() {},
    async loginGoogleMember() {
      const email = 'google@demo.com', all = users();
      if (!all[email]) { all[email] = { uid: 'u-' + rid(), pwd: rid() }; save('users', all); save('member_' + all[email].uid, { name: 'Google 示範會員', email }); }
      save('session', email); emit('auth', current());
    },
    async logout() { localStorage.removeItem(K + 'session'); emit('auth', null); },
    async resetPassword() {},

    async getMember(uid) { return load('member_' + uid, {}); },
    async saveMember(uid, data) { save('member_' + uid, { ...load('member_' + uid, {}), ...data }); },

    async getSite() { return load('site', null); },
    async saveSite(data) { save('site', data); },

    watchProducts(cb, onError, all = false) {
      const f = (list) => cb(all ? list : list.filter((p) => p.active !== false));
      listeners.products.add(f); setTimeout(() => listeners.products.has(f) && f(products())); return () => listeners.products.delete(f);
    },
    async saveProduct(p) {
      const all = products(); const id = p.id || rid();
      const i = all.findIndex((x) => x.id === id);
      if (i >= 0) all[i] = { ...p, id }; else all.push({ ...p, id });
      save('products', all); emit('products', all); return id;
    },
    async deleteProduct(id) { const all = products().filter((p) => p.id !== id); save('products', all); emit('products', all); },

    async createOrder(order) {
      const no = load('counter', 1000) + 1; save('counter', no);
      const o = { ...order, id: rid(), no, createdAt: now(), updatedAt: now() };
      const all = orders(); all.push(o); save('orders', all); emit('orders', all);
      return { id: o.id, no };
    },
    async getOrder(id) { return orders().find((o) => o.id === id) || null; },
    async myOrders(uid) { return orders().filter((o) => o.userId === uid); },
    watchOrders(cb) {
      const since = twMonthStart(Date.now()).toISOString(); let shown = 0;
      const f = () => {
        const old = orders().filter((o) => o.createdAt < since).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const page = new Set(old.slice(0, shown).map((o) => o.id));
        cb(orders().filter((o) => o.createdAt >= since || OPEN_STATUS.includes(o.status) || page.has(o.id)), old.length > shown);
      };
      listeners.orders.add(f); setTimeout(f);
      return { stop: () => listeners.orders.delete(f), async loadOlder() { shown += OLDER_PAGE; f(); } };
    },
    async reportPayment(id, report) { return this.updateOrder(id, { payReport: report, status: 'reported' }); },
    async updateOrder(id, patch, note) {
      const all = orders(); const o = all.find((x) => x.id === id);
      if (note !== undefined) save('note_' + id, note);
      Object.assign(o, patch, { updatedAt: now() }); save('orders', all); emit('orders', all);
    },
    async settleOrder(id, sign, from, patch, note) {
      const o = orders().find((x) => x.id === id);
      if (!o || !from.includes(o.status)) throw new Error(STATE_CHANGED);
      const all = products();
      const plan = stockPlan(o, sign, (pid) => all.find((p) => p.id === pid)?.stock);
      for (const p of all) if (p.id in plan.changes) p.stock = plan.changes[p.id];
      save('products', all); emit('products', all);
      await this.updateOrder(id, { ...patch, ...plan.patch }, note);
      return plan.short;
    },
    async getOrderNote(id) { return load('note_' + id, ''); },
    async saveOrderNote(id, note) { save('note_' + id, note); },

    storageEnabled: true,
    upload(file) {   // 示範模式：轉成壓縮後的 data URL
      return new Promise((res, rej) => {
        const img = new Image(); const url = URL.createObjectURL(file);
        img.onload = () => {
          const s = Math.min(1, 900 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = img.width * s; c.height = img.height * s;
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', 0.8)); URL.revokeObjectURL(url);
        };
        img.onerror = rej; img.src = url;
      });
    },
  };
}
