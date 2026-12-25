/* 存在這台裝置的資料：購物車、訪客訂單 */
import { $, S } from './core.js';
import { cartLines } from './logic.js';

const CART_KEY = 'zvon_cart';
export const cart = {
  get() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } },
  set(items) { localStorage.setItem(CART_KEY, JSON.stringify(items)); updateCartBadge(); },
  add(id, option, qty) {
    const items = this.get(); const f = items.find((i) => i.id === id && i.option === option);
    if (f) f.qty += qty; else items.push({ id, option, qty });
    this.set(items);
  },
  clear() { this.set([]); },
  lines() { return cartLines(this.get(), S.products); },
};
export function updateCartBadge() {
  const n = cart.get().reduce((a, i) => a + i.qty, 0);
  const b = $('#cartCount'); b.textContent = n; b.hidden = !n;
}

/* 訪客訂單記在本機，方便回來查看 */
const MY_KEY = 'zvon_my_orders';
export const myLocalOrders = () => { try { return JSON.parse(localStorage.getItem(MY_KEY)) || []; } catch { return []; } };
export function rememberOrder(id) { const a = myLocalOrders().filter((x) => x !== id); a.unshift(id); localStorage.setItem(MY_KEY, JSON.stringify(a.slice(0, 30))); }
export const forgetOrders = () => localStorage.removeItem(MY_KEY);
