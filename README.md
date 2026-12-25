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
| `js/app.js` | 前台入口：頁首頁尾、啟動 |
| `js/pages/` | 前台各頁：商品、購物車與結帳、訂單、會員、說明 |
| `js/local.js` | 存在顧客裝置上的資料：購物車、訪客訂單 |
| `js/core.js` | 前台與後台共用的工具、狀態、路由 |
| 根目錄另一個 `.html` 與 `js/` 內同名的 `.js` | 管理後台（獨立網頁，檔名刻意不寫在這裡） |
| `js/db.js` | 資料存取入口；正式版在 `js/db-firebase.js`，示範模式在 `js/db-demo.js` |
| `firestore.rules` | 資料庫安全規則（要貼到 Firebase） |
| `storage.rules` | 圖片上傳安全規則（有開圖片上傳才需要） |
| `js/logic.js` | 金額、運費、庫存等計算 |
| `tests/` | 自動測試：計算、全流程、安全規則、登入 token |
| `package.json` | 只給漏洞示警用，網站不需要安裝套件 |
| `images/` | 圖片資料夾（logo、首頁主圖、商品圖都可以放這裡） |

---

## 一、先在電腦上預覽（示範模式）

`js/config.js` 裡的 `apiKey` 留空時，網站會進入**示範模式**：資料只存在你自己的瀏覽器，可以先試完整流程。

- 後台是獨立網頁，直接開啟後台網址（前台沒有連結），按登入按鈕就會以示範管理員登入

---

## 二、建立 Firebase（約 15 分鐘）

1. 到 <https://console.firebase.google.com> → **新增專案**（Google Analytics 可以不開）。
2. 左側 **建構 → Authentication → 開始使用 → 登入方式 → 電子郵件/密碼 → 啟用**（會員密碼最短長度在「設定 → 密碼政策」，要和 `js/logic.js` 的 `PWD_MIN` 一致），再啟用 **Google**（後台登入用）。
3. 左側 **建構 → Firestore Database → 建立資料庫**
   - 位置選 `asia-east1（台灣）`
   - 先選「正式版模式」
4. Firestore → **規則** 分頁 → 把 `firestore.rules` 的內容整個貼上 → **發布**。
5. 專案總覽旁的齒輪 → **專案設定 → 一般 → 你的應用程式 → 新增網頁應用程式 (</>)**，取個名字，複製畫面上的 `firebaseConfig`。
6. 打開 `js/config.js`，把 `firebase: { ... }` 的六個值換成剛剛複製的內容。

### 設定自己為管理員

後台只能用 Google 帳號登入。顧客可以用 Email 和密碼，或用 Google 登入；用 Google 登入的顧客沒有後台權限。

1. 先到 [Google 帳號安全性](https://myaccount.google.com/security) 開啟**兩步驟驗證**。後台的第二道驗證由 Google 把關，沒開就等於沒有。
2. 開啟後台網址，按「用 Google 帳號登入」。第一次會顯示「沒有管理權限」，以及你的**文件 ID** 和 **google 欄位的值**。
3. Firebase → Firestore → `admins` 集合（沒有就新增）→ 文件 ID 填剛才顯示的文件 ID → 欄位名稱 `google`、類型 string、值貼上剛才顯示的值 → 儲存。
4. 重新整理後台頁面即可進入。請把網址加入書籤，前台不會顯示連結。
5. **第一次進後台時會自動建立商店設定**（沒有這一步顧客無法下單），請到「商店設定」填好**銀行帳號**與**LINE Pay 收款碼**並儲存。沒填 LINE Pay 的收款碼和連結時，官網會自動隱藏這個付款方式。

### 擋機器人（App Check，選填）

1. Google Cloud → 安全性 → **Fraud Defense（reCAPTCHA Enterprise）** → 建立金鑰：類型選「網路」、網域只填正式網域、不要開驗證題目。
2. Firebase → **App Check → 應用程式** → 註冊網頁應用程式，選 Fraud Defense，貼上金鑰。
3. 把金鑰填進 `js/config.js` 的 `appCheckKey`（公開金鑰，換金鑰時也要改 `.gitleaks.toml`）。留空就不啟用。

**不要直接按「強制執行（Enforce）」**：瀏覽器擋掉 reCAPTCHA 的客人會讀不到商品。要先在 App Check 看一段時間的統計，確認未驗證的連線很少再決定。

---

## 三、部署（GitHub Pages）

推送到 `main` 後，GitHub Actions 會先跑自動測試，**全部通過才發布**，約 3–5 分鐘生效。測試失敗時網站維持原本的版本，到 repo 的 **Actions** 分頁可以看是哪一項失敗。

- GitHub → Settings → Pages 的 **Source** 要選 **GitHub Actions**。改回「Deploy from a branch」會跳過測試直接發布。
- 只發布網頁、`css`、`js`、`images` 和 `CNAME`。網站要用到新的資料夾時，`.github/workflows/test.yml` 的 `Pack site` 也要加上。
- 自訂網域設定在 Settings → Pages 的 **Custom domain**，**不可清空**，否則網域會失效。
- 新增網域時，Firebase → Authentication → **設定 → 已授權網域**，以及 Google Cloud 的 **API 金鑰網站限制**都要加入。API 金鑰只允許正式網域，所以在自己電腦上開啟時無法登入，請用示範模式或模擬器測試。
- `firestore.rules` 不會隨 GitHub 部署，修改後要另外貼到 Firebase 發布。規則和網站程式有關聯時，兩邊要接連更新。

商品、價格、銀行帳號等**日常內容都在管理後台改**，不需要動程式。

---

## 四、日常營運流程

1. 顧客下單 → 訂單狀態「**待付款**」，顧客會看到匯款帳號或 LINE Pay 收款碼。
2. 顧客付款後在訂單頁回報（末五碼、付款時間）→ 狀態變「**已通知付款**」。
3. 你在後台核對帳戶入帳 → 按「**確認收款**」（自動扣庫存；庫存不足時會提醒，並扣到 0）。
4. 到 7-11 交貨便／全家店到店建立寄件單（後台「複製寄件資料」可一鍵複製收件人與門市）→ 寄出後填配送編號 →「**標記已出貨**」。
5. 顧客取貨後 →「**標記已完成**」。
6. 逾期未付款 →「**取消訂單**」（若已扣庫存，會補回當初實際扣掉的數量）。

後台打開訂單時會**自動核對金額**（商品單價、運費、總額、顧客回報金額），有異常會用紅色提醒。

---

## 五、商品圖片

**方法 A（免費，推薦）**：把照片放到 GitHub 的 `images/` 資料夾（建議先壓縮到寬 1200px 以內），在後台商品圖片欄填 `images/檔名.jpg`。外部圖片只接受 `https://` 開頭的網址。

**方法 B（後台直接上傳）**：Firebase 升級 **Blaze 方案**（需綁信用卡，小店用量通常在免費額度內）→ 建立 Storage → 貼上 `storage.rules` → 把 `js/config.js` 的 `useStorage` 改成 `true`。開啟後顧客也能上傳付款截圖。

其他可以替換的圖：
- `images/hero.svg` 首頁主圖 → 可在後台「商店設定 → 首頁主圖」改成你的照片
- 關於我們圖片 → 可在後台「商店設定 → 關於我們圖片」設定
- Logo：把 logo 圖檔放 `images/logo.png`，在 `config.js` 填 `logoUrl: 'images/logo.png'`
- `images/og.jpg`：分享到 LINE／FB 時顯示的預覽圖（建議 1200×630）

---

## 六、Email 通知（選填）

客人下單後寄通知給店家，**不會寄信給客人**。EmailJS 的金鑰會公開在網頁裡，如果收件人可以由網頁決定，陌生人就能用你的信箱寄信給任何人。

1. 到 <https://www.emailjs.com> 註冊（免費每月 200 封），連接寄信用的 Gmail。
2. 只建立一個 Email Template，**To Email 直接填店家信箱；To、CC、BCC、Reply To、From Name 都不要用變數**。信件標題和內容可用：
   `{{order_no}} {{items}} {{shipping}} {{payment}} {{total}}`
   變數都用兩個大括號；三個大括號不會過濾網頁語法，不要使用。
3. 不要開啟範本的自動回覆（Auto-Reply），那會寄信給客人填的信箱。
4. 把 Public Key、Service ID、Template ID 填進 `config.js` 的 `emailjs`。

通知信可能有假的（任何人都能觸發），以後台看到的訂單為準。信裡不放客人的姓名、電話、Email 和連結：個資不交給 EmailJS，也避免假通知夾帶釣魚網址。

---

## 安全設計說明

- 網站沒有自己的伺服器，**金額驗證由 Firestore 安全規則負責**：每件商品單價必須等於資料庫售價、小計必須正確、運費依免運門檻重算、數量不可超過庫存、款式必須存在，訂單編號只能隨新訂單加 1。改網頁程式碼也無法用低價下單。
- 一筆訂單最多 6 種商品（安全規則的運算上限）。
- 訂單的內部備註存在 `orders/{訂單 ID}/private/admin`，只有管理員能讀取。
- 後台網址不好猜，但這個倉庫是公開的，檔名仍找得到。真正的保護是登入與安全規則。
- 後台只接受 Google 登入，而且必須是 `admins` 文件的 `google` 欄位指定的那個 Google 帳號。只有密碼，或把別的 Google 帳號綁上來，都進不了後台。
- 管理員名單存在 Firestore 的 `admins` 集合，只能從 Firebase 主控台新增，不會出現在網站原始碼裡。
- 訂單網址含 20 碼隨機 ID，知道網址的人才看得到該筆訂單，無法列出別人的訂單。
- 銀行帳號、LINE Pay 收款碼存在公開的商店設定裡（顧客付款需要看到），請不要在商店設定放任何不該公開的資訊。
- 下單不會保留庫存，庫存在後台「確認收款」時才扣除。同商品的不同款式共用同一個庫存。
- 顧客只能在「待付款」時回報付款一次；填錯時請顧客私訊，由店家在內部備註更正。
- 下架商品只有管理員讀得到。
- `index.html` 設有 CSP，只允許載入本站與 Firebase、Google 登入、Google Fonts 等用得到的資源。後台網頁有自己的 CSP。更換外部服務時兩份都要檢查。
- 網站被其他網頁用框架嵌入時會清空畫面並停止執行，避免有人用透明框架騙人點擊（點擊劫持）。

### 自動測試

每次推送，GitHub Actions 會自動跑下面三種測試（`.github/workflows/test.yml`），都不會碰到正式資料。全部通過才會發布網站。

- `node --test tests/unit.test.mjs`：金額、運費、庫存等計算（程式在 `js/logic.js`）
- `node tests/e2e.mjs`：用 Chrome 以示範模式走一遍下單、付款、出貨、會員與後台，並檢查手機版有沒有超出畫面。需要 Node 22 以上和 Chrome
- `python3 tests/rules_test.py`：資料庫安全規則（見下一段）

### 修改安全規則後的測試

規則每次最多 1000 個運算，目前 6 種商品已接近上限。修改 `firestore.rules` 後，務必重跑測試，全部通過再發布：

1. 啟動 Firestore 模擬器（只在自己電腦上，不會碰到正式資料）。需要 Java 25 以上，語系要設成英文：
   `java -Duser.language=en -Duser.country=US -Duser.script= -jar cloud-firestore-emulator-<版本>.jar --host 127.0.0.1 --port 8085 --project_id zvon-test`
2. 執行 `python3 tests/rules_test.py`。內容包含正常下單、竄改金額、越權讀寫，以及 6 種商品的運算餘裕。

`python3 tests/token_test.py` 會拿偽造的登入 token 去讀正式資料庫，確認都被拒絕。它只讀取，不會寫入。

### 套件漏洞示警

`package.json` 只用來讓 GitHub Dependabot 知道 Firebase 的版本，網站不需要安裝套件。更換 `js/db-firebase.js` 的 `FB_VER` 時要一起改。

### 金鑰外洩掃描

每次推送、每週一，GitHub Actions 會用 gitleaks 掃描整個倉庫（含歷史）。設定在 `.github/workflows/gitleaks.yml` 與 `.gitleaks.toml`。

掃描失敗代表可能有金鑰外洩：先到該服務**作廢並更換金鑰**，再處理程式碼。只刪掉檔案沒有用，因為歷史紀錄裡還看得到。
