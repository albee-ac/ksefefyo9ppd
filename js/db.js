/* 資料層：同一組介面，兩種實作
   - FirebaseDB：正式上線（Firestore + Auth + 選用 Storage）
   - DemoDB：示範模式（資料存在瀏覽器 localStorage）*/
import { CONFIG } from './config.js';
import { demoProducts } from './demo-data.js';

const FB_VER = '12.15.0';   // 換版本時同步改 package.json，漏洞示警才會準
const fb = (m) => `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${m}.js`;

export const DEMO = !CONFIG.firebase.apiKey;
export const PWD_MIN = 8;   // 會員密碼最短長度，要和 Firebase → Authentication → 設定 → 密碼政策一致

/* 同一商品的不同款式共用庫存，合併計算數量：{ 商品 ID: 總數量 } */
export function qtyByProduct(items) {
  const m = {};
  for (const i of items) m[i.id] = (m[i.id] || 0) + Number(i.qty);
  return m;
}
/* 計算確認收款（扣庫存）或取消（補回）後的庫存。
   扣除時記下實際扣掉的數量（stockTaken），取消時只補回這個數量 */
function stockPlan(o, sign, stockOf) {
  const changes = {}, short = [];
  const patch = { stockDeducted: sign < 0, stockTaken: {} };
  if (sign < 0 ? o.stockDeducted : !o.stockDeducted) return { changes, short, patch: {} };
  const want = qtyByProduct(o.items);
  for (const id of Object.keys(want)) {
    const stock = stockOf(id);
    if (typeof stock !== 'number') continue;      // 不限數量或商品已刪除
    const n = sign < 0 ? Math.min(want[id], Math.max(0, stock)) : (o.stockTaken ? o.stockTaken[id] || 0 : want[id]);
    if (sign < 0) { patch.stockTaken[id] = n; if (n < want[id]) short.push(id); }
    if (n) changes[id] = stock + sign * n;
  }
  return { changes, short, patch };
}
const STATE_CHANGED = '訂單狀態已經變更，請重新開啟訂單再操作';

/* ---------------------------------------------------------------- */
/*  Firebase                                                         */
/* ---------------------------------------------------------------- */
/* 先自己載入 reCAPTCHA，確定能用才啟動 App Check。
   Firebase 內建的載入方式在 reCAPTCHA 被擋時（廣告阻擋程式、公司網路）會一直等，商品就讀不出來 */
export function loadRecaptcha(ms = 3000) {
  return new Promise((resolve) => {
    const s = document.createElement('script');
    const timer = setTimeout(() => resolve(false), ms);
    const done = (ok) => { clearTimeout(timer); resolve(ok); };
    s.src = 'https://www.google.com/recaptcha/enterprise.js?render=explicit';
    s.async = true;
    s.onerror = () => done(false);
    s.onload = () => { const g = window.grecaptcha?.enterprise; if (g) g.ready(() => done(true)); else done(false); };
    document.head.append(s);
  });
}
async function createFirebaseDB() {
  const [{ initializeApp }, A, F, C] = await Promise.all([
    import(fb('app')), import(fb('auth')), import(fb('firestore')),
    CONFIG.appCheckKey ? Promise.all([import(fb('app-check')), loadRecaptcha()]).then(([m, ok]) => ok && m).catch(() => null) : null,
  ]);
  const app = initializeApp(CONFIG.firebase);
  if (C) {
    try {
      C.initializeAppCheck(app, { provider: new C.ReCaptchaEnterpriseProvider(CONFIG.appCheckKey), isTokenAutoRefreshEnabled: true });
    } catch (e) { console.warn('App Check 未啟動', e); }
  }
  /* 前台只用 Email 登入，不載入 Google 登入視窗的程式（CSP 也不允許）；後台網頁的 <html data-admin> 才載入 */
  const auth = A.initializeAuth(app, {
    persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence, A.browserSessionPersistence],
    popupRedirectResolver: 'admin' in document.documentElement.dataset ? A.browserPopupRedirectResolver : undefined,
  });
  const db = F.getFirestore(app);
  let S = null;
  if (CONFIG.useStorage) S = { mod: await import(fb('storage')) };
  if (S) S.storage = S.mod.getStorage(app);

  const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
    addDoc, query, where, onSnapshot, runTransaction, writeBatch, serverTimestamp } = F;
  const withId = (d) => ({ id: d.id, ...d.data() });
  const ts = (v) => (v && v.toDate ? v.toDate().toISOString() : v);
  const noteRef = (id) => doc(db, 'orders', id, 'private', 'admin');
  const fixOrder = (o) => ({ ...o, createdAt: ts(o.createdAt), updatedAt: ts(o.updatedAt) });

  /* 和 firestore.rules 的 isAdmin 一致：必須用 Google 登入，而且是 admins 文件指定的那個 Google 帳號 */
  const googleId = (u) => u.providerData.find((p) => p.providerId === 'google.com')?.uid || '';
  async function isAdmin(u) {
    try {
      if ((await u.getIdTokenResult()).signInProvider !== 'google.com') return false;
      const s = await getDoc(doc(db, 'admins', u.uid));
      return s.exists() && !!googleId(u) && s.data().google === googleId(u);
    } catch { return false; }
  }

  return {
    /* withAdmin：後台才需要查詢是否為管理員 */
    onAuth(cb, withAdmin = false) {
      return A.onAuthStateChanged(auth, async (u) => {
        if (!u) return cb(null);
        cb({ uid: u.uid, email: u.email, googleId: googleId(u), isAdmin: withAdmin && await isAdmin(u) });
      });
    },
    async register(email, pwd, name) {
      const c = await A.createUserWithEmailAndPassword(auth, email, pwd);
      await setDoc(doc(db, 'members', c.user.uid), { name: name.slice(0, 100), email, createdAt: serverTimestamp() });
    },
    login: (email, pwd) => A.signInWithEmailAndPassword(auth, email, pwd),
    loginGoogle() {   // 只有後台使用
      const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      return A.signInWithPopup(auth, p);
    },
    logout: () => A.signOut(auth),
    resetPassword: (email) => A.sendPasswordResetEmail(auth, email),

    async getMember(uid) {
      const s = await getDoc(doc(db, 'members', uid));
      return s.exists() ? s.data() : {};
    },
    saveMember: (uid, data) => setDoc(doc(db, 'members', uid), data, { merge: true }),

    async getSite() {
      const s = await getDoc(doc(db, 'config', 'site'));
      return s.exists() ? s.data() : null;
    },
    saveSite: (data) => setDoc(doc(db, 'config', 'site'), data),

    /* 訪客只能讀上架中的商品；all = true（管理員）才讀全部 */
    watchProducts(cb, onError, all = false) {
      const col = collection(db, 'products');
      let first = true;
      return onSnapshot(all ? col : query(col, where('active', '==', true)), { includeMetadataChanges: true }, (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;      // 還沒連上伺服器，不能當成沒有商品
        if (!first && !snap.docChanges().length) return;
        first = false; cb(snap.docs.map(withId));
      }, onError);
    },
    async saveProduct(p) {
      const { id, ...data } = p;
      if (id) { await setDoc(doc(db, 'products', id), data); return id; }
      return (await addDoc(collection(db, 'products'), data)).id;
    },
    deleteProduct: (id) => deleteDoc(doc(db, 'products', id)),

    /* 建立訂單：用交易取得流水號，規則會驗證編號、運費與總額 */
    async createOrder(order) {
      const cref = doc(db, 'counters', 'orders');
      const oref = doc(collection(db, 'orders'));
      const attempt = () => runTransaction(db, async (tx) => {
        const c = await tx.get(cref);
        const next = c.exists() ? c.data().value + 1 : 1001;
        tx.set(cref, { value: next });
        tx.set(doc(db, 'counters', 'last'), { orderId: oref.id, no: next, at: serverTimestamp() });
        tx.set(oref, { ...order, no: next, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        return next;
      });
      /* 兩人同時下單時，較晚的一筆會因編號已被用掉而被規則拒絕，重新取號再試 */
      for (let left = 3; ; left--) {
        try { return { id: oref.id, no: await attempt() }; } catch (e) {
          if (e.code !== 'permission-denied' || !left) throw e;
          await new Promise((r) => setTimeout(r, 150 + Math.random() * 350));
        }
      }
    },
    async getOrder(id) {
      const s = await getDoc(doc(db, 'orders', id));
      return s.exists() ? fixOrder(withId(s)) : null;
    },
    async myOrders(uid) {
      const s = await getDocs(query(collection(db, 'orders'), where('userId', '==', uid)));
      return s.docs.map((d) => fixOrder(withId(d)));
    },
    watchAllOrders(cb) {
      return onSnapshot(collection(db, 'orders'), (snap) => cb(snap.docs.map((d) => fixOrder(withId(d)))));
    },
    reportPayment: (id, report) => updateDoc(doc(db, 'orders', id),
      { payReport: report, status: 'reported', updatedAt: serverTimestamp() }),
    /* 內部備註存在只有管理員能讀的子集合；note 為 undefined 時不動備註 */
    async updateOrder(id, patch, note) {
      const b = writeBatch(db);
      b.update(doc(db, 'orders', id), { ...patch, updatedAt: serverTimestamp() });
      if (note !== undefined) b.set(noteRef(id), { note, updatedAt: serverTimestamp() });
      await b.commit();
    },
    /* 改狀態並調整庫存（sign：-1 扣除、+1 補回），用交易避免重複扣或補回過多。
       from：允許的原狀態。回傳庫存不足的商品 ID */
    settleOrder: (id, sign, from, patch, note) => runTransaction(db, async (tx) => {
      const oref = doc(db, 'orders', id);
      const s = await tx.get(oref);
      if (!s.exists() || !from.includes(s.data().status)) throw new Error(STATE_CHANGED);
      const o = s.data(); const stock = {};
      for (const pid of Object.keys(qtyByProduct(o.items))) {
        const p = await tx.get(doc(db, 'products', pid));
        stock[pid] = p.exists() ? p.data().stock : undefined;
      }
      const plan = stockPlan(o, sign, (pid) => stock[pid]);
      for (const [pid, n] of Object.entries(plan.changes)) tx.update(doc(db, 'products', pid), { stock: n });
      tx.update(oref, { ...patch, ...plan.patch, updatedAt: serverTimestamp() });
      if (note !== undefined) tx.set(noteRef(id), { note, updatedAt: serverTimestamp() });
      return plan.short;
    }),
    async getOrderNote(id) {
      const s = await getDoc(noteRef(id));
      return s.exists() ? s.data().note || '' : '';
    },
    saveOrderNote: (id, note) => setDoc(noteRef(id), { note, updatedAt: serverTimestamp() }),

    storageEnabled: !!S,
    async upload(file, path) {
      if (!S) throw new Error('未啟用圖片上傳');
      const r = S.mod.ref(S.storage, path);
      await S.mod.uploadBytes(r, file, { contentType: file.type });
      return S.mod.getDownloadURL(r);
    },
  };
}

/* ---------------------------------------------------------------- */
/*  Demo（localStorage）                                             */
/* ---------------------------------------------------------------- */
function createDemoDB() {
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
    watchAllOrders(cb) { listeners.orders.add(cb); setTimeout(() => cb(orders())); return () => listeners.orders.delete(cb); },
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

export const dbReady = DEMO ? Promise.resolve(createDemoDB()) : createFirebaseDB();
