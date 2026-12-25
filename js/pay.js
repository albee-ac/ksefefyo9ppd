/* 前台顯示哪些付款方式：後台沒填 LINE Pay 收款碼或連結時，官網自動隱藏 LINE Pay */
import { S, safeUrl } from './core.js';

export const linePayOn = () => {
  const { qrImage, link } = S.site.linePay;
  return !!safeUrl(qrImage) || (/^https:/i.test(link || '') && !!safeUrl(link));
};
