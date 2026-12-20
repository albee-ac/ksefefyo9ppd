/* 資料層：同一組介面，兩種實作
   - FirebaseDB：正式上線（Firestore + Auth + 選用 Storage）
   - DemoDB：示範模式（資料存在瀏覽器 localStorage）*/
import { CONFIG } from './config.js';
import { demoProducts } from './demo-data.js';

const FB_VER = '12.15.0';
const fb = (m) => `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${m}.js`;

export const DEMO = !CONFIG.firebase.apiKey;

/* ---------------------------------------------------------------- */
/*  Firebase                                                         */
/* ---------------------------------------------------------------- */
async function createFirebaseDB() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(fb('app')), import(fb('auth')), import(fb('firestore')),
  ]);
  const app = initializeApp(CONFIG.firebase);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  let S = null;
  if (CONFIG.useStorage) S = { mod: await import(fb('storage')) };
  if (S) S.storage = S.mod.getStorage(app);

  const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
    addDoc, query, where, onSnapshot, runTransaction, serverTimestamp } = F;
  const withId = (d) => ({ id: d.id, ...d.data() });
  const ts = (v) => (v && v.toDate ? v.toDate().toISOString() : v);
  const fixOrder = (o) => ({ ...o, createdAt: ts(o.createdAt), updatedAt: ts(o.updatedAt) });

  async function isAdmin(uid) {
    try { return (await getDoc(doc(db, 'admins', uid))).exists(); } catch { return false; }
  }

  return {
    onAuth(cb) {
      return A.onAuthStateChanged(auth, async (u) => {
        if (!u) return cb(null);
        cb({ uid: u.uid, email: u.email, isAdmin: await isAdmin(u.uid) });
      });
    },
    async register(email, pwd, name) {
      const c = await A.createUserWithEmailAndPassword(auth, email, pwd);
      await setDoc(doc(db, 'members', c.user.uid), { name, email, createdAt: serverTimestamp() });
    },
    login: (email, pwd) => A.signInWithEmailAndPassword(auth, email, pwd),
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

    watchProducts(cb) {
      return onSnapshot(collection(db, 'products'), (snap) => cb(snap.docs.map(withId)));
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
      const no = await runTransaction(db, async (tx) => {
        const c = await tx.get(cref);
        const next = c.exists() ? c.data().value + 1 : 1001;
        tx.set(cref, { value: next });
        tx.set(oref, { ...order, no: next, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        return next;
      });
      return { id: oref.id, no };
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
    updateOrder: (id, patch) => updateDoc(doc(db, 'orders', id), { ...patch, updatedAt: serverTimestamp() }),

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
  const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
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
      if (pwd.length < 6) fail('auth/weak-password');
      all[email] = { uid: 'u-' + rid(), pwd }; save('users', all);
      save('member_' + all[email].uid, { name, email });
      save('session', email); emit('auth', current());
    },
    async login(email, pwd) {
      const u = users()[email];
      if (!u || u.pwd !== pwd) fail('auth/invalid-credential');
      save('session', email); emit('auth', current());
    },
    async logout() { localStorage.removeItem(K + 'session'); emit('auth', null); },
    async resetPassword() {},

    async getMember(uid) { return load('member_' + uid, {}); },
    async saveMember(uid, data) { save('member_' + uid, { ...load('member_' + uid, {}), ...data }); },

    async getSite() { return load('site', null); },
    async saveSite(data) { save('site', data); },

    watchProducts(cb) { listeners.products.add(cb); setTimeout(() => cb(products())); return () => listeners.products.delete(cb); },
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
    async updateOrder(id, patch) {
      const all = orders(); const o = all.find((x) => x.id === id);
      Object.assign(o, patch, { updatedAt: now() }); save('orders', all); emit('orders', all);
    },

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
