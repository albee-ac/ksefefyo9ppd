/* =========================================================
   ZVON 官網設定檔 —— 上線前只需要改這個檔案
   ========================================================= */

export const CONFIG = {
  /* ---------- 1. Firebase 設定 ----------
     到 Firebase 主控台 → 專案設定 → 一般 → 你的應用程式 → SDK 設定，
     把 firebaseConfig 的內容貼過來。
     apiKey 留空 = 「示範模式」：資料只存在瀏覽器裡，方便先預覽與測試。 */
  firebase: {
    apiKey: 'AIzaSyAS1I1PH4fvIqJh09FaHtzLBvd7zRDN_2g',
    authDomain: 'zvon-accessories.firebaseapp.com',
    projectId: 'zvon-accessories',
    storageBucket: 'zvon-accessories.firebasestorage.app',
    messagingSenderId: '1039911868037',
    appId: '1:1039911868037:web:5f3ba33f35dc761777bbec',
  },

  /* App Check（擋機器人）的 reCAPTCHA Enterprise 網站金鑰。這是公開金鑰，留空 = 不啟用。 */
  appCheckKey: '6Lc9nlAuAAAAABPTArFKKj-0M14uxZtcQJgjia1N',

  /* 是否使用 Firebase Storage 上傳圖片（需要 Blaze 方案，綁卡但有免費額度）。
     false：商品圖請放在 GitHub 的 images/ 資料夾或貼圖片網址；
            顧客付款截圖改為填寫「帳號末五碼」或私訊截圖。 */
  useStorage: false,

  /* ---------- 2. 品牌資訊 ---------- */
  brand: {
    name: 'ZVON',
    subtitle: 'ACCESSORIES',
    tagline: 'Handmade · Selection',
    description: '手作飾品｜選品｜客製飾品｜婚禮小物',
    logoUrl: '',            // 有正式 logo 圖檔就填，例如 'images/logo.png'；留空用內建文字 logo
    instagram: 'https://www.instagram.com/zvon__accessories/',
    line: '',               // LINE 官方帳號連結（選填）
    email: '',              // 聯絡信箱（選填）
  },

  /* ---------- 3. 商品分類 ---------- */
  categories: ['耳環', '項鍊', '手鍊', '髮飾', '戒指', '選品', '客製・婚禮小物'],

  /* ---------- 4. 預設商店設定 ----------
     上線後可在「管理後台 → 商店設定」修改，會覆蓋這裡的值。 */
  site: {
    announcement: '全館滿 NT$1,000 免運｜7-11・全家超商取貨',
    freeShippingThreshold: 1000,
    shippingFees: { '711': 60, family: 60 },
    bank: {
      bankName: '',         // 例：台新銀行
      bankCode: '',         // 例：812
      account: '',          // 帳號
      holder: '',           // 戶名（選填）
    },
    linePay: {
      qrImage: '',          // LINE Pay 收款碼圖片網址，例如 'images/linepay-qr.png'
      link: '',             // LINE Pay 收款連結（選填）
    },
    paymentDeadlineDays: 3, // 下單後幾天內需付款
  },

  /* ---------- 5. 新訂單 Email 通知（選填，用 EmailJS）----------
     客人下單後寄通知給店家，不會寄給客人。收件人固定寫在 EmailJS 的範本裡。留空就不寄信。 */
  emailjs: {
    publicKey: 'IuqiPcdkQlDG0-myn',
    serviceId: 'service_bbe7yuh',
    templateId: 'template_j7i6gmg',
  },

  /* 示範模式的管理員帳號（只在 apiKey 留空時有用） */
  demoAdmin: { email: 'admin@demo.com', password: 'demo1234' },
};
