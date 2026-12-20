/* 示範模式用的範例商品（正式上線後不會用到） */

const TONES = ['#EFE9E1', '#E7E2DA', '#F1ECE4', '#E4DED5', '#ECE6DC', '#E9E4DE'];

/* 產生一張柔和底色＋植物線稿的佔位圖 */
export function placeholder(label, i = 0) {
  const bg = TONES[i % TONES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
<rect width="600" height="600" fill="${bg}"/>
<g fill="none" stroke="#9C9286" stroke-width="2" stroke-linecap="round">
<path d="M300 400 C298 340 302 280 300 220"/>
<path d="M300 330 C270 315 255 290 252 262"/><path d="M300 300 C330 285 345 262 348 236"/>
<path d="M300 270 C276 255 266 236 265 214"/><path d="M300 245 C320 232 330 214 331 196"/>
</g>
<g fill="#B5A994"><circle cx="252" cy="258" r="5"/><circle cx="348" cy="232" r="5"/><circle cx="265" cy="210" r="4"/><circle cx="331" cy="192" r="4"/><circle cx="300" cy="214" r="5"/></g>
<text x="300" y="460" text-anchor="middle" font-family="Georgia,serif" font-size="26" letter-spacing="6" fill="#7D756B">${label}</text>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function demoProducts() {
  const list = [
    ['珍珠細鍊手鍊', 680, '手鍊', '淡水珍珠搭配極細鋼鍊，日常百搭。', ['15cm', '16cm', '17cm'], true],
    ['金葉片耳環', 520, '耳環', '霧金葉片與小珍珠，輕盈不壓耳。', ['耳針', '耳夾'], true],
    ['乾燥花圓片耳環', 480, '耳環', '封存真實乾燥花，每一副花色都略有不同。', ['耳針', '耳夾'], true],
    ['蝴蝶結緞帶髮夾', 420, '髮飾', '奶茶色絲絨緞帶，日常或約會都適合。', [], false],
    ['極簡金屬髮抓夾', 390, '髮飾', '霧面金屬質感，大小適中好夾。', [], false],
    ['方鍊幾何項鍊', 880, '項鍊', '幾何吊飾搭配方鍊，層次感十足。', ['40cm', '45cm'], false],
    ['細圈珍珠戒', 450, '戒指', '可微調大小的開口戒。', [], false],
    ['香氛蠟燭禮盒', 980, '選品', '水泥質感容器、木芯燭火，附 ZVON 小卡。', [], true],
    ['客製刻字手鍊', 890, '客製・婚禮小物', '可刻字母或日期，製作期約 7–10 個工作天。', ['15cm', '16cm', '17cm'], false],
  ];
  return list.map(([name, price, category, description, options, isNew], i) => ({
    id: 'demo' + (i + 1), name, price, category, description, options, isNew,
    images: [placeholder('ZVON', i)], stock: i === 6 ? 0 : 10, active: true, sort: i,
  }));
}
