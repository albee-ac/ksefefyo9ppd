/* 資料層入口：有填 Firebase 金鑰就連正式資料庫，留空就用示範模式 */
import { CONFIG } from './config.js';
import { createDemoDB } from './db-demo.js';
import { createFirebaseDB } from './db-firebase.js';

export { PWD_MIN, qtyByProduct } from './logic.js';   // 更新後 10 分鐘內，瀏覽器可能還留著舊檔案會從這裡讀取
export const DEMO = !CONFIG.firebase.apiKey;
export const dbReady = DEMO ? Promise.resolve(createDemoDB()) : createFirebaseDB();
