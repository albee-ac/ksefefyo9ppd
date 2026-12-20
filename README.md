# ZVON Accessories 官網

GitHub Pages（免費主機）＋ Firebase（資料庫、會員登入）的品牌官網。

- **金流**：銀行匯款、LINE Pay（顧客付款後在訂單頁回報，店家在後台確認收款）
- **物流**：7-11 超商取貨、全家超商取貨，**滿 NT$1,000 免運**
- **後台**：訂單管理（確認收款、出貨、取消）、商品管理、商店設定

---

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 網站外框（頁首、頁尾） |
| `css/style.css` | 所有樣式（顏色在最上面的 `:root` 可以改） |
| `js/config.js` | **設定檔：上線前只需要改這裡** |
| `js/app.js` | 前台：首頁、商品、購物車、結帳、訂單、會員 |
| `js/admin.js` | 管理後台 |
| `js/db.js` | 資料存取（Firebase／示範模式） |
| `firestore.rules` | 資料庫安全規則（要貼到 Firebase） |
| `storage.rules` | 圖片上傳安全規則（有開圖片上傳才需要） |
| `images/` | 圖片資料夾（logo、首頁主圖、商品圖都可以放這裡） |

---

## 一、先在電腦上預覽（示範模式）

`js/config.js` 裡的 `apiKey` 留空時，網站會進入**示範模式**：資料只存在你自己的瀏覽器，可以先試完整流程。

- 示範管理員帳號：`admin@demo.com`／`demo1234`
- 登入後到 `#/admin` 就是管理後台

---

## 二、建立 Firebase（約 15 分鐘）

1. 到 <https://console.firebase.google.com> → **新增專案**（名稱例如 `zvon-shop`，Google Analytics 可以不開）。
2. 左側 **建構 → Authentication → 開始使用 → 登入方式 → 電子郵件/密碼 → 啟用**。
3. 左側 **建構 → Firestore Database → 建立資料庫**
   - 位置選 `asia-east1（台灣）`
   - 先選「正式版模式」
4. Firestore → **規則** 分頁 → 把 `firestore.rules` 的內容整個貼上 → **發布**。
5. 專案總覽旁的齒輪 → **專案設定 → 一般 → 你的應用程式 → 新增網頁應用程式 (</>)**，取個名字，複製畫面上的 `firebaseConfig`。
6. 打開 `js/config.js`，把 `firebase: { ... }` 的六個值換成剛剛複製的內容。

### 設定自己為管理員

1. 網站上線後（或在電腦預覽時），到「會員」頁**註冊**你自己的帳號。
2. 登入後，會員中心最下方會顯示 **會員 ID**，複製它。
3. Firebase → Firestore → **開始集合** → 集合 ID 填 `admins` → 文件 ID 貼上你的會員 ID → 新增一個欄位 `name`（字串，填你的名字）→ 儲存。
4. 重新整理網站，會員中心會出現「進入管理後台」。
5. **第一次進後台時會自動建立商店設定**（沒有這一步顧客無法下單），請到「商店設定」填好**銀行帳號**與**LINE Pay 收款碼**並儲存。

---

## 三、上傳到 GitHub Pages

1. 到 <https://github.com> 註冊或登入 → 右上角 **＋ → New repository**
   - 名稱：`zvon`（或你喜歡的名字）
   - 選 **Public**（免費帳號的 GitHub Pages 需要公開倉庫）→ Create repository
2. 在倉庫頁面點 **uploading an existing file**，把整個 `zvon-website` 資料夾**裡面**的所有檔案和資料夾拖進去 → Commit changes。
   - `.nojekyll` 是隱藏檔，Mac 在 Finder 按 `Cmd + Shift + .` 就看得到，記得一起上傳。
3. 倉庫 **Settings → Pages → Build and deployment → Source：Deploy from a branch → Branch：main / (root) → Save**。
4. 等 1–2 分鐘，網址會是 `https://你的帳號.github.io/zvon/`。
5. **重要**：Firebase → Authentication → **設定 → 已授權網域 → 新增網域**，加入 `你的帳號.github.io`（以後有自訂網域也要加）。

### 之後要改網站

在 GitHub 網頁上點檔案 → 鉛筆圖示編輯 → Commit，約 1 分鐘後生效。商品、價格、銀行帳號等**日常內容都在管理後台改**，不需要動程式。

### 使用自己的網域（選填）

買好網域（例如 `zvon.tw`）後，在 Settings → Pages → Custom domain 填入，並依 GitHub 指示到網域商設定 DNS。記得把新網域也加進 Firebase 已授權網域。

---

## 四、日常營運流程

1. 顧客下單 → 訂單狀態「**待付款**」，顧客會看到匯款帳號或 LINE Pay 收款碼。
2. 顧客付款後在訂單頁回報（末五碼、付款時間）→ 狀態變「**已通知付款**」。
3. 你在後台核對帳戶入帳 → 按「**確認收款**」（自動扣庫存）。
4. 到 7-11 交貨便／全家店到店建立寄件單（後台「複製寄件資料」可一鍵複製收件人與門市）→ 寄出後填配送編號 →「**標記已出貨**」。
5. 顧客取貨後 →「**標記已完成**」。
6. 逾期未付款 →「**取消訂單**」（若已扣庫存會自動補回）。

後台打開訂單時會**自動核對金額**（商品單價、運費、總額、顧客回報金額），有異常會用紅色提醒。

---

## 五、商品圖片

**方法 A（免費，推薦）**：把照片放到 GitHub 的 `images/` 資料夾（建議先壓縮到寬 1200px 以內），在後台商品圖片欄填 `images/檔名.jpg`。

**方法 B（後台直接上傳）**：Firebase 升級 **Blaze 方案**（需綁信用卡，小店用量通常在免費額度內）→ 建立 Storage → 貼上 `storage.rules` → 把 `js/config.js` 的 `useStorage` 改成 `true`。開啟後顧客也能上傳付款截圖。

其他可以替換的圖：
- `images/hero.svg` 首頁主圖 → 可在後台「商店設定 → 首頁主圖」改成你的照片
- `images/about.svg` 關於我們
- Logo：把 logo 圖檔放 `images/logo.png`，在 `config.js` 填 `logoUrl: 'images/logo.png'`
- `images/og.jpg`：分享到 LINE／FB 時顯示的預覽圖（建議 1200×630）

---

## 六、Email 通知（選填）

1. 到 <https://www.emailjs.com> 註冊（免費每月 200 封），連接你的 Gmail。
2. 建立兩個 Email Template（店家通知、顧客確認），內容可用這些變數：
   `{{order_no}} {{order_url}} {{customer_name}} {{customer_email}} {{customer_phone}} {{items}} {{shipping}} {{payment}} {{total}} {{note}}`
   顧客範本的收件人填 `{{customer_email}}`，店家範本填你的信箱。
3. 把 Public Key、Service ID、兩個 Template ID 填進 `config.js` 的 `emailjs`。

---

## 安全設計說明

- 網站沒有自己的伺服器，**金額驗證由 Firestore 安全規則負責**：每件商品單價必須等於資料庫售價、小計必須正確、運費依免運門檻重算、訂單編號必須連號。改網頁程式碼也無法用低價下單。
- 一筆訂單最多 10 種商品（安全規則的限制）。
- 管理員名單存在 Firestore 的 `admins` 集合，只能從 Firebase 主控台新增，不會出現在網站原始碼裡。
- 訂單網址含 20 碼隨機 ID，知道網址的人才看得到該筆訂單，無法列出別人的訂單。
- 銀行帳號、LINE Pay 收款碼存在公開的商店設定裡（顧客付款需要看到），請不要在商店設定放任何不該公開的資訊。
