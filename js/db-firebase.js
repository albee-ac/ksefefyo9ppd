/* 資料層：正式上線（Firestore + Auth + 選用 Storage）。介面要和 db-demo.js 一致 */
import { CONFIG } from './config.js';
import { OLDER_PAGE, OPEN_STATUS, STATE_CHANGED, qtyByProduct, stockPlan, twMonthStart } from './logic.js';

const FB_VER = '12.15.0';   // 換版本時同步改 package.json，漏洞示警才會準
const fb = (m) => `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${m}.js`;

/* 先自己載入 reCAPTCHA，確定能用才啟動 App Check。
   Firebase 內建的載入方式在 reCAPTCHA 被擋時（廣告阻擋程式、公司網路）會一直等，商品就讀不出來 */
function loadRecaptcha(ms = 3000) {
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
export async function createFirebaseDB() {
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
  /* 後台網頁的 <html data-admin> 一開始就載入 Google 登入視窗的程式；前台等客人打開登入頁才載入，見 prepareGoogle */
  const auth = A.initializeAuth(app, {
    persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence, A.browserSessionPersistence],
    popupRedirectResolver: 'admin' in document.documentElement.dataset ? A.browserPopupRedirectResolver : undefined,
  });
  const googleProvider = () => { const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
  /* 前台的 Google 登入視窗用另一個 app 開，只有登入頁會載入，不拖慢其他頁。
     Safari 和手機要在按下按鈕前就載好，否則視窗會被瀏覽器擋住 */
  let googleAuth = null;
  const prepareGoogle = () => (googleAuth ??= A.initializeAuth(initializeApp(CONFIG.firebase, 'google'), {
    persistence: A.inMemoryPersistence, popupRedirectResolver: A.browserPopupRedirectResolver,
  }));
  const db = F.getFirestore(app);
  let S = null;
  if (CONFIG.useStorage) S = { mod: await import(fb('storage')) };
  if (S) S.storage = S.mod.getStorage(app);

  const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
    addDoc, query, where, orderBy, limit, startAfter, onSnapshot, runTransaction, writeBatch, serverTimestamp } = F;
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
        cb({ uid: u.uid, email: u.email, name: u.displayName || '', googleId: googleId(u), isAdmin: withAdmin && await isAdmin(u) });
      });
    },
    async register(email, pwd, name) {
      const c = await A.createUserWithEmailAndPassword(auth, email, pwd);
      await setDoc(doc(db, 'members', c.user.uid), { name: name.slice(0, 100), email, createdAt: serverTimestamp() });
    },
    login: (email, pwd) => A.signInWithEmailAndPassword(auth, email, pwd),
    loginGoogle: () => A.signInWithPopup(auth, googleProvider()),   // 只有後台使用
    prepareGoogle,
    /* 會員用 Google 登入；第一次登入會自動建立會員資料 */
    async loginGoogleMember() {
      const r = await A.signInWithPopup(prepareGoogle(), googleProvider());
      const { user } = await A.signInWithCredential(auth, A.GoogleAuthProvider.credentialFromResult(r));
      const ref = doc(db, 'members', user.uid);
      try {
        if (!(await getDoc(ref)).exists()) await setDoc(ref, { name: (user.displayName || '').slice(0, 100), email: user.email, createdAt: serverTimestamp() });
      } catch (e) { console.warn('會員資料未建立', e); }      // 已經登入成功，不要顯示成登入失敗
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
    /* 後台訂單：即時監看未結束與本月的訂單，更早的分批讀取，避免每次打開都讀完全部（用掉免費額度）。
       cb(訂單清單, 是否還有更早的)。回傳 { stop, loadOlder } */
    watchOrders(cb, onError) {
      const col = collection(db, 'orders'), since = twMonthStart(Date.now());
      const live = [null, null], older = new Map();
      let more = false, cursor = null, stopped = false;
      const isLive = (id) => live.some((m) => m?.has(id));
      const push = () => {
        if (stopped || live.includes(null)) return;      // 兩個清單都到齊才顯示，避免數字跳動
        cb([...new Map([...older, ...live[0], ...live[1]]).values()], more);
      };
      /* 離開即時清單的訂單（例如把上個月的訂單標記完成）改放到較早的清單，才不會從畫面消失 */
      const keep = async (ref) => {
        const s = await getDoc(ref);
        if (s.exists()) older.set(s.id, fixOrder(withId(s))); else older.delete(ref.id);
        if (!isLive(ref.id)) push();
      };
      const watch = (i, q) => onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        if (live[i] ? !snap.docChanges().length : snap.metadata.fromCache) return;      // 第一次要等伺服器的完整結果，暫存的可能不齊
        live[i] = new Map(snap.docs.map((d) => [d.id, fixOrder(withId(d))]));
        for (const c of snap.docChanges()) if (c.type === 'removed') keep(c.doc.ref).catch(onError);
        push();
      }, onError);
      const olderQuery = (n) => query(col, where('createdAt', '<', since), orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(n));
      const stops = [watch(0, query(col, where('status', 'in', OPEN_STATUS))), watch(1, query(col, where('createdAt', '>=', since)))];
      getDocs(olderQuery(1)).then((s) => { more = !s.empty; push(); }).catch(onError);
      return {
        stop() { stopped = true; stops.forEach((f) => f()); },
        async loadOlder() {
          const s = await getDocs(olderQuery(OLDER_PAGE));
          s.docs.forEach((d) => older.set(d.id, fixOrder(withId(d))));
          cursor = s.docs.at(-1) || cursor; more = s.size === OLDER_PAGE; push();
        },
      };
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
