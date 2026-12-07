// 糯米糍号 · 主逻辑
// 核心循环：看星图 → 算油耗 → 跃迁 → 扫描 → 三段式日志（档案/手记/评星）→ 做决定 → 解锁下一站。
// 评星不是装饰：高评星多给星尘，TRAPPIST-1e 的信标让后续航程打八折，熔岩星近轨会咬护盾，
// K2-18 b 是补给站，样本攒够 5 份才能校准去开普勒-452b 的远距跃迁。
import { WORLDS, FLEET_START, starsOf } from './data.js';
import { sfx, music } from './audio.js';

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const shotMode = query.get('shot');

const S = {
  ...FLEET_START,
  done: [], journal: [], ly: 0, beacon: false, beacons: 0,
  here: null, picked: null, usedRevisit: [], drifting: false, path: [], day: 1, modes: [], fuelUsed: 0,
};

const world = (key) => WORLDS.find((w) => w.key === key);
const price = (w) => Math.max(2, Math.round(w.cost * (S.beacon ? 0.8 : 1)));
// 回访已探索的星球走的是探明航线，油耗半价——补给和补立信标因此永远回得去。
const tripPrice = (w) => (S.done.includes(w.key) ? Math.max(1, Math.round(price(w) / 2)) : price(w));
// 任务天数：每段航程按距离耗时（约 22 光年/天），回访走探明航线耗时减半。
// 天数是软性维度——参与节奏评价与称号，不设硬失败，免得和自由选星打架。
const legDays = (w) => Math.max(1, Math.round(w.ly / 22));
const tripDays = (w) => (S.done.includes(w.key) ? Math.max(1, Math.ceil(legDays(w) / 2)) : legDays(w));
const DAY_BUDGET = 90;
// 双速模式：每一跳单独选——🚀疾行原价原速；🐢慢行燃料六折、天数翻倍。
// 时间的代价由报告的节奏评价与称号承担，所以慢行不是无脑最优：全程慢行到不了「风驰电掣」。
const ECO_FUEL = 0.6;
const modePrice = (w, mode) => (mode === 'eco' ? Math.max(1, Math.ceil(tripPrice(w) * ECO_FUEL)) : tripPrice(w));
const modeDays = (w, mode) => (mode === 'eco' ? tripDays(w) * 2 : tripDays(w));
const canGo = (w) => !w.need || S.samples >= w.need;

function speak(line) {
  el('bubble').textContent = line;
  el('sr-status').textContent = line;
}

// 资源飘字：每次燃料/护盾/星尘/样本增减，都在舷窗上飘出明确的 +/− 数字，
// 让玩家亲眼看见自己的每个决定在改什么，而不是数字在角落里悄悄变。
const RES_META = { fuel: ['⛽ 燃料', 'm-fuel'], powder: ['🛡 防粘粉', 'm-powder'], dust: ['✨ 星尘', 'm-dust'], samples: ['🧪 样本', 'm-samples'] };
function floatFx(fx) {
  const layer = el('float-layer'); if (!layer) return;
  let i = 0;
  for (const [k, v] of Object.entries(fx || {})) {
    if (!v) continue;
    const [label, meterId] = RES_META[k] || [k, null];
    const chip = document.createElement('span');
    chip.className = 'fx-chip ' + (v > 0 ? 'plus' : 'minus');
    chip.textContent = `${label} ${v > 0 ? '+' : '−'}${Math.abs(v)}`;
    chip.style.top = (18 + i * 9) + '%';
    chip.style.animationDelay = (i * 0.12) + 's';
    layer.appendChild(chip);
    window.setTimeout(() => chip.remove(), 2400);
    const m = meterId && el(meterId);
    if (m) { m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); }
    i += 1;
  }
}

function paintMeters() {
  el('m-fuel').textContent = Math.round(S.fuel);
  el('m-powder').textContent = Math.round(S.powder);
  el('m-dust').textContent = Math.round(S.dust);
  el('m-samples').textContent = S.samples;
  el('m-visited').textContent = `${S.done.length} / ${WORLDS.length}`;
  el('m-day').textContent = `D${S.day} / ${DAY_BUDGET}`;
  el('m-day-bar').style.width = `${Math.min(100, (S.day / DAY_BUDGET) * 100)}%`;
  el('m-fuel-bar').style.width = `${Math.max(0, Math.min(100, S.fuel))}%`;
  el('m-powder-bar').style.width = `${Math.max(0, Math.min(100, S.powder))}%`;
  el('m-ly').textContent = S.ly.toLocaleString('en-US');
  const upcoming = WORLDS.find((w) => !S.done.includes(w.key));
  el('goal-text').textContent = S.done.length === WORLDS.length
    ? '考察完成！打开右边的考察报告看总结'
    : upcoming ? `前往 ${upcoming.cn}（${upcoming.ly} 光年 · 燃料 ${price(upcoming)}）` : '自由巡航';
  el('win-target').textContent = S.done.length === WORLDS.length
    ? '🏆 考察完成 · 回港看报告'
    : upcoming ? `🎯 下一站：${upcoming.cn} · ${upcoming.ly} 光年` : '';
  el('cabinet-items').innerHTML = S.journal.length
    ? S.journal.map((j) => `<span>🎁 ${j.gift}</span>`).join('')
    : '<span class="none">还没有纪念品，去探索吧</span>';
  if (S.journal.length) {
    const last = S.journal[S.journal.length - 1];
    el('ticker-text').innerHTML = `<b>${last.no} ${last.cn}</b> ${starsOf(last.rating)}「${last.verdict.replace(/^[★☆]+\s*/, '')}」— ${last.outcome}`;
  }
  paintRoute();
}

// 航线规划器：把还没去的星球按图上顺序排成一条线，算出总油耗和当前油量够不够。
function paintRoute() {
  const rest = WORLDS.filter((w) => !S.done.includes(w.key));
  if (!rest.length) { el('m-route').textContent = '全图点亮 ✓'; el('m-route-note').textContent = '六颗星球全部写进日志了'; return; }
  const total = rest.reduce((sum, w) => sum + price(w), 0);
  el('m-route').textContent = `余下 ${rest.length} 站 · 共 ${total} 燃料`;
  el('m-route-note').textContent = S.fuel >= total
    ? '油量够跑完剩下的全部航线，放心大胆飞'
    : `还差 ${Math.ceil(total - S.fuel)} 燃料：半价回访补给/补信标，或紧急转换`;
}

function lookAt(w, caption) {
  el('view-img').src = w ? w.pic : 'assets/earth.jpg';
  el('place-title').textContent = w ? `${w.cn} · ${w.en}` : '地球 · 出发港';
  el('place-note').textContent = caption || (w ? `NASA 公开影像/艺术概念图 · ${w.en}` : '舷窗实景：NASA 公开影像（本地离线包）');
}

function briefing() {
  el('console-title').textContent = '任务简报';
  el('console-body').innerHTML = `
    <p>从地球出发，点亮 <b>6 颗真实系外行星</b>。玩法一句话：看星图 → 算油 → 跃迁 → 扫描 → 写日志 → 做决定。每一跳自己选速度：🚀 疾行烧油赶路，或 🐢 慢行省油耗日子。</p>
    <div class="stat-strip"><span>🌍 6 颗真实行星</span><span>🛣 最远 1,400 光年</span><span>📅 90 天任务期</span><span>🔭 数据源 NASA Exoplanet Archive</span><span>📴 全离线 · 零网络请求</span></div>
    <div class="row"><span>航线</span><b>完全自由选星（推荐先近后远）</b></div>
    <div class="row"><span>终局</span><b>S 级 · 开普勒-452b（1400 光年）</b></div>
    <div class="row"><span>解锁</span><b>样本 ≥ 5 才能校准远距跃迁</b></div>
    <p class="card-note">🧭 船长锦囊：K2-18 b 能补给，TRAPPIST-1e 的信标让后面全部航程省油 20%，巨蟹座 55 e 是高风险高回报。已探索的星球能半价回访（补给、补信标都行），左轨还有星尘换燃料的紧急转换——不会锁死的，放心飞。</p>`;
  el('console-btns').innerHTML = '<button class="main" id="go-first">🚀 一键前往第一站：比邻星 b（⛽8）</button><button id="go-map">🗺 打开星图，自己选航线</button>';
  el('go-map').onclick = () => { sfx.tap(); showMap(); };
  el('go-first').onclick = () => { sfx.tap(); fly(world('proxima')); };
}

function markTabs(view) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.view === view));
}

function showMap() {
  markTabs('map');
  el('starmap').classList.remove('hide');
  const svg = el('route-svg'); const nodes = el('map-nodes');
  svg.innerHTML = ''; nodes.innerHTML = '';
  // 连线只画已经飞过的航段（航迹）：未飞的星球之间不连线，免得玩家误以为有固定路线。
  // 每颗星的油耗写在它自己的节点和右侧清单里，选星完全自由。
  const ptOf = { earth: { x: 7, y: 80 } };
  for (const w of WORLDS) ptOf[w.key] = { x: w.pos[0], y: w.pos[1] };
  const seq = ['earth', ...S.path];
  for (let i = 0; i < seq.length - 1; i++) {
    const a = ptOf[seq[i]]; const b = ptOf[seq[i + 1]];
    if (a && b) svg.innerHTML += `<line class="flown" x1="${a.x * 10}" y1="${a.y * 5.6}" x2="${b.x * 10}" y2="${b.y * 5.6}"/>`;
  }
  // 下一站推荐：够得着、还没去过的星球里油耗最低的那颗，给它金色脉冲圈当视觉锚点
  const nextTarget = WORLDS.filter((w) => !S.done.includes(w.key) && canGo(w))
    .sort((a, b) => price(a) - price(b))[0];
  for (const w of WORLDS) {
    const btn = document.createElement('button');
    const visited = S.done.includes(w.key); const locked = !canGo(w);
    btn.className = 'planet-dot' + (visited ? ' done' : locked ? ' locked' : ' fresh') + (nextTarget && w.key === nextTarget.key ? ' target' : '');
    btn.style.left = w.pos[0] + '%'; btn.style.top = w.pos[1] + '%';
    btn.innerHTML = `<span class="orb" style="background:${visited ? '#a5dcba' : locked ? '#54678c' : '#f0aac2'}">${visited ? '✓' : locked ? '🔒' : ''}</span>` +
      `<b>${visited || !locked ? w.cn : '🔒 未知星球'}</b>` +
      `<small>${visited ? '✅ 已探索 · 可半价回访 ⛽' + tripPrice(w) + ' · 📅' + tripDays(w) + '天' : locked ? w.hint + `（需样本 ${w.need}）` : (nextTarget && w.key === nextTarget.key ? '🎯 下一站推荐 · ' : '') + w.hint + ' · ⛽' + price(w) + ' · 📅' + legDays(w) + '天 · ' + w.danger.split(' · ')[0]}</small>`;
    btn.onclick = () => fly(w);
    nodes.appendChild(btn);
  }
  el('console-title').textContent = '星图 · 航线与油耗';
  el('console-body').innerHTML = WORLDS.map((w) => {
    if (!canGo(w)) return `<div class="row"><span>🔒 ${w.cn}</span><b>${w.ly} 光年 · 需样本 ${w.need} 校准</b></div>`;
    const visited = S.done.includes(w.key);
    return `<div class="row leg-row"><span>${visited ? '✅' : '🪐'} ${w.cn}${visited ? '（回访半价）' : ''}</span><span class="leg-btns"><button class="leg-btn" data-fly="fast:${w.key}">🚀 ${modePrice(w, 'fast')}油·${modeDays(w, 'fast')}天</button><button class="leg-btn eco" data-fly="eco:${w.key}">🐢 ${modePrice(w, 'eco')}油·${modeDays(w, 'eco')}天</button></span></div>`;
  }).join('') +
    '<p class="card-note">每一跳自己选速度：🚀 疾行省天数、耗更多燃料 · 🐢 慢行省燃料、耗更多天数。点星球默认疾行；远跳先补给、先立信标。</p>';
  el('console-body').querySelectorAll('[data-fly]').forEach((b) => {
    b.onclick = () => { const [m, k] = b.dataset.fly.split(':'); fly(world(k), m); };
  });
  el('console-btns').innerHTML = '<button id="go-back">↩ 回驾驶舱</button>';
  el('go-back').onclick = hideMap;
  speak('星图展开啦！想去哪颗点哪颗，没有固定路线；每一跳还能自己选速度：疾行烧油赶路，慢行省油耗日子。薄荷绿的线是我们飞过的航迹。');
}

function hideMap() {
  el('starmap').classList.add('hide');
  markTabs('deck');
}

// —— 防软锁的最后一道闸：漂流者结局 ——
// 把所有生路都算尽：手头燃料 + 星尘能换的燃料 + 够得着的回访补给/星尘（按半价路费贪心模拟）。
// 只有当最便宜的可飞航线也超过这个上限时，才判定真的无路可走。
function rescueCeiling() {
  let f = S.fuel, d = S.dust;
  const pool = WORLDS.filter((w) => S.done.includes(w.key) && !S.usedRevisit.includes(w.key) && w.revisit);
  let changed = true;
  while (changed) {
    changed = false;
    for (const w of [...pool]) {
      if (modePrice(w, 'eco') <= f + 4 * Math.floor(Math.max(0, d) / 10)) {
        const fx = (w.key === 'trappist' && !S.beacon) ? { dust: -8 } : w.revisit.fx;
        if (fx.fuel) f += fx.fuel;
        if (fx.dust) d += fx.dust;
        pool.splice(pool.indexOf(w), 1);
        changed = true;
      }
    }
  }
  return f + 4 * Math.floor(Math.max(0, d) / 10);
}

function isStranded() {
  const rest = WORLDS.filter((w) => !S.done.includes(w.key));
  if (!rest.length || S.drifting) return false;
  const ceiling = rescueCeiling();
  const beaconPotential = !S.beacon && S.done.includes('trappist') && !S.usedRevisit.includes('trappist');
  // 最便宜的生路按慢行六折算：慢行够得着，就不算绝路。
  const effPrice = (w) => Math.max(1, Math.ceil((beaconPotential && !S.beacon ? Math.max(2, Math.round(w.cost * 0.8)) : price(w)) * ECO_FUEL));
  const reachable = rest.filter((w) => canGo(w));
  if (reachable.some((w) => effPrice(w) <= ceiling)) return false;
  if (reachable.length) return true;
  // 剩下的全被样本门槛锁住时：样本还能不能再涨，能涨就不算绝路
  const samplePotential = S.samples + (S.done.includes('proxima') && !S.usedRevisit.includes('proxima') ? 1 : 0);
  return rest.every((w) => !w.need || samplePotential < w.need);
}

function startDrifting() {
  S.drifting = true;
  sfx.err();
  speak('燃料见底了：所有航线都够不着，补给和转换也接不上了。糯米糍号进入漂流模式——别怕，日志还在，星星还在。本船长这就生成漂流版考察报告。');
  window.setTimeout(() => showReport(true), 1000);
}

function fly(w, mode = 'fast') {
  if (S.drifting) { sfx.err(); speak('我们正在漂流中。飞是飞不动了，但日志和报告都在——这一趟的故事，已经写在里面了。'); return; }
  const revisit = S.done.includes(w.key);
  if (!canGo(w)) { sfx.err(); speak(`还飞不了：去 ${w.cn} 需要样本 ≥ ${w.need} 来校准远距跃迁。先在近处多采几份样本吧。`); return; }
  const eco = mode === 'eco';
  const cost = modePrice(w, mode);
  const days = modeDays(w, mode);
  if (S.fuel < cost) {
    sfx.err();
    if (!eco && S.fuel >= modePrice(w, 'eco')) {
      speak(`疾行去 ${w.cn} 油不够（要 ${cost}）！航线清单里有 🐢 慢行：燃料只要 ${modePrice(w, 'eco')}（六折），代价是多花一倍天数（${modeDays(w, 'eco')} 天）。`);
      return;
    }
    if (isStranded()) { startDrifting(); return; }
    speak('燃料不够啦！已探索的星球能半价回访：回 K2-18 b 补给、回 TRAPPIST-1e 补立信标都行；再不行，左轨有「紧急转换」，星尘能换燃料。慢行也能省油：燃料六折、天数翻倍。');
    return;
  }
  sfx.jump(); hideMap();
  const warp = el('warpfx');
  warp.innerHTML = '✦ 跃 迁 中 ✦' + Array.from({ length: 14 }, (_, i) =>
    `<i class="streak" style="top:${4 + i * 7}%;animation-delay:${(i % 5) * 0.09}s"></i>`).join('');
  warp.classList.remove('hide');
  el('window').classList.add('shaking');
  speak(eco
    ? (revisit
      ? `慢行回访 ${w.cn}：燃料 −${cost}（六折），沿着探明航线慢慢飘 ${days} 天。老地方，不着急。`
      : `慢行巡航去 ${w.cn}：燃料 −${cost}（六折），慢慢飘 ${days} 天。星星不催我们。`)
    : (revisit
      ? `回访 ${w.cn}：探明航线半价，燃料 −${cost}，${days} 天航程。老地方，我们回来了。`
      : `跃迁！目标 ${w.cn}，${w.ly} 光年，燃料 −${cost}，${days} 天航程。抓稳——星尘在往后跑！`));
  window.setTimeout(() => {
    warp.classList.add('hide');
    el('window').classList.remove('shaking');
    S.fuel -= cost; S.ly += w.ly;
    S.fuelUsed += cost;
    S.day += days;
    S.modes.push(eco ? 'eco' : 'fast');
    S.path.push(w.key);
    floatFx({ fuel: -cost });
    park(w, revisit); paintMeters();
  }, shotMode ? 80 : 1150);
}

function park(w, again) {
  S.here = w;
  lookAt(w);
  el('console-title').textContent = `${w.no} · ${again ? '再次抵达' : '抵达'}`;
  const canRevisit = again && w.revisit && !S.usedRevisit.includes(w.key);
  el('console-body').innerHTML = again
    ? `<p>这颗星已经写进日志了（${w.no}），但探明航线随时能回访，油耗半价。</p>` +
      (canRevisit ? `<p class="card-note">🔁 这里还能做一件事：<b>${w.revisit.t}</b>（${w.revisit.d}）</p>` : '<p>这里的回访事项已经做过了，去星图选下一颗吧。</p>')
    : `<p>抵达前，它只有一条模糊线索：</p><p class="card-note">🔭 ${w.hint}</p><p>点「开始扫描」，揭晓它的真实档案、宜居度评星和船长手记。</p>`;
  el('console-btns').innerHTML = again
    ? (canRevisit ? `<button class="main pick" id="go-revisit">🔁 ${w.revisit.t}<small>${w.revisit.d}</small></button>` : '') + '<button id="go-map2">🗺 打开星图</button>'
    : '<button class="main" id="go-scan">🔍 开始扫描 SCAN</button><button id="go-map2">🗺 回星图</button>';
  el('go-map2').onclick = showMap;
  const scanBtn = el('go-scan'); if (scanBtn) scanBtn.onclick = () => runScan(w);
  const revBtn = el('go-revisit'); if (revBtn) revBtn.onclick = () => doRevisit(w);
  speak(again ? `又回到 ${w.cn} 啦，它的那页日志还在。` : `到了！舷窗外就是 ${w.cn}。先别激动——扫描仪，启动！`);
}

function runScan(w) {
  sfx.ping();
  el('scanfx').classList.remove('hide');
  let pct = 0;
  const phrases = ['正在扫描… 光谱分析中', '正在扫描… 大气成分解析', '正在扫描… 表面温度测绘', '扫描完成！'];
  const timer = window.setInterval(() => {
    pct += shotMode ? 40 : 9;
    el('scan-fill').style.width = Math.min(100, pct) + '%';
    el('scan-text').textContent = phrases[Math.min(phrases.length - 1, Math.floor(pct / 30))];
    if (pct >= 100) {
      window.clearInterval(timer);
      window.setTimeout(() => { el('scanfx').classList.add('hide'); unveil(w); }, shotMode ? 40 : 260);
    }
  }, shotMode ? 30 : 110);
}

// 扫描揭晓 = 一张三段式日志卡：客观档案 / 船长手记 / 宜居度评星，外加本题的风险与抉择。
function unveil(w) {
  el('console-title').textContent = `${w.no} · 扫描结果`;
  el('console-body').innerHTML = `
    <div class="nasa-badge">🌍 真实系外行星 · 数据源 NASA Exoplanet Archive · ${w.en}</div>
    <div class="big-stars">${starsOf(w.rating)}</div><span class="pill">${w.verdict.replace(/^[★☆]+\s*/, '')}</span>
    <div class="data-grid">
      <div><span>距离</span><b>${w.ly} 光年</b></div>
      <div><span>大小</span><b>${w.size}</b></div>
      <div class="hot"><span>温度</span><b>${w.temp}</b></div>
      <div><span>公转周期</span><b>${w.orbit}</b></div>
      <div><span>大气</span><b>${w.air}</b></div>
      <div class="danger-cell"><span>危险度</span><b>${w.danger}</b></div>
    </div>
    <p style="margin-top:7px"><b>客观档案：</b>${w.facts}</p>
    <p class="card-note">🧑‍🚀 <b>船长手记：</b>${w.diary}</p>
    <p class="card-event">📡 <b>特殊事件：</b>${w.event}</p>
    <p class="card-risk">⚠ ${w.hazard}</p>
    <p style="margin-top:7px"><b>轮到你做决定：</b>每颗星球的选项都不一样，收益和代价都写在按钮上。红框的是高风险选项，得失都标出来了。</p>`;
  el('console-btns').innerHTML = w.options.map((o, i) => {
    const risky = o.gamble || (o.fx && o.fx.powder <= -20);
    return `<button class="pick${risky ? ' risky' : ''}" data-pick="${i}">▶ ${o.t}${risky ? '<em class="risk-tag">⚠ 高风险</em>' : ''}<small>${o.d}</small></button>`;
  }).join('');
  document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => settle(w, w.options[Number(b.dataset.pick)]); });
  sfx.win();
  speak(`扫描完成！${w.cn}，宜居度 ${starsOf(w.rating)}——「${w.verdict}」。档案和手记都写好了，就差你拍板。`);
}

// 回访行动：每颗已探索星球可做一次。TRAPPIST-1e 特殊：没立过信标的，回访可以补立——
// 这正是 v2 软锁的堵点之一，现在这条后路是真的能走的。
function doRevisit(w) {
  let r = w.revisit;
  if (w.key === 'trappist' && !S.beacon) {
    r = { t: '补插糯米糍信标', fx: { dust: -8, samples: 1 }, beacon: true, out: '信标补上了！粉色小星亮起来，往后每条航线打八折——这趟回访太值了。' };
  }
  for (const [k, v] of Object.entries(r.fx)) {
    if (v < 0 && (S[k] || 0) + v < 0) { sfx.err(); speak(`资源不够：${RES_META[k] ? RES_META[k][0] : k} 不够付这次回访的代价。`); return; }
  }
  for (const [k, v] of Object.entries(r.fx)) S[k] = Math.max(0, (S[k] || 0) + v);
  S.powder = Math.min(100, S.powder); S.fuel = Math.min(140, S.fuel);
  floatFx(r.fx);
  if (r.beacon) { S.beacons += 1; S.beacon = true; }
  S.usedRevisit.push(w.key);
  // 回访不覆盖发现日志：追加一条回访记录，写清做了什么、结果如何；评星保持不变。
  S.journal.push({ kind: 'revisit', no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: '', diary: '', gift: null, pick: r.t, outcome: r.out });
  paintMeters();
  el('console-title').textContent = `${w.no} · 回访完成`;
  el('console-body').innerHTML = `<p class="card-note">🔁 <b>${r.t}：</b>${r.out}</p><p>已探索 ${S.done.length} / 6。打开星图，继续航程。</p>`;
  el('console-btns').innerHTML = '<button class="main" id="go-map3">🗺 打开星图 · 下一站</button><button id="go-log2">📖 查看航行日志</button>';
  el('go-map3').onclick = showMap;
  el('go-log2').onclick = showJournal;
  sfx.win();
  speak(r.out);
}

function settle(w, opt) {
  // 赌博型选项先掷骰子：赢了拿满额，输了吃失败结算——结局写进玩家自己的日志。
  let fx = opt.fx, out = opt.out, gambled = '';
  if (opt.gamble) {
    const won = Math.random() < 0.5;
    fx = won ? opt.fx : opt.failFx;
    out = won ? opt.out : opt.failOut;
    gambled = won ? '🎲 赌赢了！' : '🎲 赌输了。';
  }
  for (const [k, v] of Object.entries(fx)) S[k] = Math.max(0, (S[k] || 0) + v);
  S.powder = Math.min(100, S.powder); S.fuel = Math.min(140, S.fuel);
  floatFx(fx);
  if (opt.beacon) { S.beacons += 1; if (!S.beacon) S.beacon = true; }
  if (!S.done.includes(w.key)) S.done.push(w.key);
  S.journal.push({ kind: 'discovery', no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: opt.t, outcome: (gambled ? gambled : '') + out });
  paintMeters();
  const next = WORLDS.find((x) => !S.done.includes(x.key));
  el('console-title').textContent = `${w.no} · 已写入日志`;
  el('console-body').innerHTML = `<p class="card-note">📖 <b>航行日志 ${w.no}：</b>${(gambled ? gambled : '') + out}</p>
    <p>收藏柜新增：🎁 ${w.gift}</p>
    <p>${S.done.length === WORLDS.length ? '🎉 六颗星球全部点亮！去生成考察总结报告吧。' : `已探索 ${S.done.length} / 6。下一站推荐：${next ? next.cn : ''}`}</p>`;
  el('console-btns').innerHTML = S.done.length === WORLDS.length
    ? '<button class="main" id="go-report">🏆 生成考察总结报告</button><button id="go-map3">🗺 星图</button>'
    : '<button class="main" id="go-map3">🗺 打开星图 · 下一站</button><button id="go-log">📖 查看航行日志</button>';
  el('go-map3').onclick = showMap;
  const rep = el('go-report'); if (rep) rep.onclick = showReport;
  const log = el('go-log'); if (log) log.onclick = showJournal;
  sfx.win();
  speak(((gambled ? gambled : '') + out) + (S.done.length === WORLDS.length ? ' 全部点亮啦！本船长宣布：考察完成！' : ''));
}

const FACE = '<svg viewBox="0 0 120 110" width="50" height="46"><ellipse cx="60" cy="62" rx="46" ry="40" fill="#f7c8d8"/><circle cx="44" cy="60" r="5" fill="#37333f"/><circle cx="76" cy="60" r="5" fill="#37333f"/><ellipse cx="34" cy="72" rx="8" ry="5" fill="#f09bb4"/><ellipse cx="86" cy="72" rx="8" ry="5" fill="#f09bb4"/><path d="M52 74 Q60 81 68 74" stroke="#37333f" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';

function entryHtml(j) {
  if (j.kind === 'revisit') {
    return `<article class="entry revisit"><div class="face">${FACE}</div><div>
      <h3>🔁 回访 · ${j.cn} <span style="color:#e79e35">${starsOf(j.rating)}</span></h3>
      <p class="meta">${j.en} · 回访记录 · 宜居度评星不变</p>
      <p><b>回访决定「${j.pick}」：</b>${j.outcome}</p></div></article>`;
  }
  return `<article class="entry"><div class="face">${FACE}</div><div>
    <h3>${j.no} · ${j.cn} <span style="color:#e79e35">${starsOf(j.rating)}</span></h3>
    <p class="meta">${j.en} · 距离 ${j.ly} 光年 · 「${j.verdict.replace(/^[★☆]+\s*/, '')}」 · 纪念品：${j.gift}</p>
    <p><b>客观档案：</b>${j.facts}</p><p><b>船长手记：</b>${j.diary}</p>
    <p><b>决定「${j.pick}」：</b>${j.outcome}</p></div></article>`;
}

function showJournal() {
  el('overlay-body').innerHTML = '<h2>📖 糯米糍号 · 航行日志（三段式：档案 / 手记 / 评星）</h2>' +
    (S.journal.length ? S.journal.map(entryHtml).join('') : '<p>还没有日志。先去探索一颗星球吧。</p>');
  el('overlay').classList.remove('hide');
}

// 报告不是固定成绩单：它按玩家这一局真实走过的顺序、做过的决定来生成。
const optOf = (j) => { const w = WORLDS.find((x) => x.cn === j.cn); return w ? w.options.find((o) => o.t === j.pick) : null; };

function showReport(driftingArg) {
  const isDrift = driftingArg === true || S.drifting;
  const discoveries = S.journal.filter((j) => j.kind !== 'revisit');
  const lastPick = {};
  for (const j of S.journal) lastPick[j.cn] = j.pick;
  const best = [...discoveries].sort((a, b) => b.rating - a.rating)[0];
  const picks = discoveries.map(optOf).filter(Boolean);
  const risky = picks.filter((o) => o.gamble || (o.fx && o.fx.powder <= -20)).length;
  const beacons = picks.filter((o) => o.beacon).length;
  const medals = [];
  if (S.done.length === WORLDS.length) medals.push(['🌟', '全图点亮', '六颗星球全部写进日志']);
  if (S.samples >= 10) medals.push(['🧪', '样本大师', `采集样本 ${S.samples} 份`]);
  if (discoveries.length >= 5) medals.push(['🎁', '收藏家', `收藏柜摆满 ${discoveries.length} 件纪念品`]);
  if (risky >= 2) medals.push(['🔥', '冒险家', `做了 ${risky} 次高风险决定`]);
  if (S.fuel >= 30) medals.push(['⛽', '节油船长', `返航时还剩 ${Math.round(S.fuel)} 燃料`]);
  if (beacons >= 1) medals.push(['🛰', '信标工程师', `立了 ${beacons} 座信标`]);
  const captainLine = isDrift
    ? '船长总结：油是烧完了，星星还亮着。没飞完的航线记在账上——这份漂流日志，就是我们来过的证明。'
    : S.done.length < WORLDS.length
    ? '考察还没走完——报告先写到这里，剩下的星星等我们回来补上。'
    : risky >= 2
      ? '船长总结：你比本船长还敢赌，熔岩都敢伸手捞。很好，星辰大海就喜欢这样的人。'
      : S.fuel >= 30 && S.samples >= 10
        ? '船长总结：油没见底、样本塞满舱、表亲家也去过了。这一趟，本船长打满分。'
        : '船长总结：稳扎稳打，点亮了六颗星。糯米糍号的日志写满了，我们回家。';
  const route = ['地球', ...discoveries.map((j) => j.cn)]
    .map((x) => `<span class="route-chip">${x}</span>`).join('<span class="route-arrow">→</span>');
  // 称号：按完成度与收获授予，让这一趟有个「段位」——靠前作品的等级外显打法。
  const rank = S.done.length >= 6 && S.samples >= 10 ? '👑 糯米糍传奇'
    : S.done.length >= 6 ? '🌟 远航家'
    : S.done.length >= 4 ? '🧭 星图师'
    : S.done.length >= 2 ? '🔭 勘测员' : '🌱 见习船长';
  // 节奏评价：天数只做软评价（不设硬失败），但路线长短真的会影响这句判语。
  const pace = S.done.length >= WORLDS.length
    ? (S.day <= 80 ? '⚡ 风驰电掣——路线干净利落' : S.day <= 95 ? '🎯 稳扎稳打——节奏刚刚好' : '🐢 慢工细活——沿途没少看风景')
    : '🧭 仍在路上——故事未完待续';
  // 遗憾量化：没点亮的星球还藏着多少样本与星尘，估算出来写在报告里，留个下一趟的念想。
  const unexplored = WORLDS.filter((w) => !S.done.includes(w.key));
  const missedSamples = unexplored.reduce((s, w) => s + Math.max(0, ...w.options.map((o) => (o.fx && o.fx.samples) || 0)), 0);
  const missedDust = unexplored.reduce((s, w) => s + Math.max(0, ...w.options.map((o) => (o.fx && o.fx.dust) || 0)), 0);
  const regretLine = unexplored.length === 0
    ? '🌌 <b>遗憾清零：</b>六颗星全部点亮，一颗都没有错过。'
    : `🕳 <b>未竟之旅：</b>还有 ${unexplored.length} 颗星未点亮（${unexplored.map((w) => w.cn).join('、')}），估算错过样本约 ${missedSamples} 份、星尘约 ${missedDust}——下一趟把它们补上。`;
  el('overlay-body').innerHTML = `<h2>🏆 《糯米糍号星际考察总结报告》${isDrift ? ' · 漂流者结局（未完成版）' : ''}</h2>
    <p>船长：糯米糍（粉色毛绒团子） · 飞船：糯米糍号 · 出发地：地球</p>
    <div class="rank-banner">🏅 本次远征称号：<b>${rank}</b><span>📅 任务用时 <b>${S.day} 天</b>（预算 ${DAY_BUDGET} 天）· 节奏评价：<b>${pace}</b>${S.modes.length ? ` · 🚀疾行 ${S.modes.filter((m) => m === 'fast').length} 段 / 🐢慢行 ${S.modes.filter((m) => m === 'eco').length} 段` : ''}</span></div>
    <div class="progress-line"><span>📅 任务进度 D${S.day} / ${DAY_BUDGET} 天</span><div class="track"><i style="width:${Math.min(100, (S.day / DAY_BUDGET) * 100)}%"></i></div><span>⛽ 航行耗油 ${S.fuelUsed}（出发 110 · 剩余 ${S.fuel}）</span></div>
    <p class="regret-line">${regretLine}</p>
    ${isDrift ? '<p class="card-risk" style="margin-top:8px">🛟 <b>漂流者结局：</b>燃料耗尽，所有航线与补给都已够不着，糯米糍号进入漂流模式。这不是失败结算——你探索过的星球、走过的航线、赢到的勋章，全都在这份报告里。</p>' : ''}
    <div class="summary"><div><b>${S.done.length} / 6</b>已探索星球</div><div><b>${S.ly.toLocaleString('en-US')}</b>总航行（光年）</div><div><b>${S.samples}</b>采集样本</div><div><b>${Math.round(S.dust)}</b>星尘结余</div></div>
    <p class="route-line">🧭 <b>你的航线：</b>${route}</p>
    <table><tr><th>星球</th><th>距离</th><th>宜居度</th><th>船长判语</th><th>你的决定</th></tr>
    ${discoveries.map((j) => `<tr><td>${j.cn}</td><td>${j.ly} 光年</td><td>${starsOf(j.rating)}</td><td>${j.verdict.replace(/^[★☆]+\s*/, '')}</td><td>${lastPick[j.cn] || j.pick}</td></tr>`).join('')}</table>
    ${best ? `<div class="best-pick">🌟 <b>最宜居推荐 · 船长钦定：${best.cn}</b>（${starsOf(best.rating)}）<br>${best.diary}</div>` : ''}
    <p class="captain-line">🧑‍🚀 ${captainLine}</p>
    ${medals.length ? `<h3 class="report-h">🏅 本次远征勋章</h3><div class="medals">${medals.map((m) => `<div class="medal"><b>${m[0]} ${m[1]}</b><small>${m[2]}</small></div>`).join('')}</div>` : ''}
    ${discoveries.length ? `<h3 class="report-h">🎁 船长收藏柜</h3><div class="shelf">${discoveries.map((j) => `<span>🎁 ${j.gift}<small>${j.cn}</small></span>`).join('')}</div>` : ''}
    <p style="margin-top:10px">数据来源：NASA Exoplanet Archive 与 NASA 公开影像（图片已打包进游戏本地，离线可用）。本报告按你这一局的航线与决定生成，可截图留念。</p>`;
  el('overlay').classList.remove('hide');
}

// 配乐开关：原创 Web Audio 合成，默认关
el('music-btn').onclick = () => {
  const on = music.toggle();
  el('music-btn').textContent = on ? '🎵 配乐：开' : '🎵 配乐：关';
  el('music-btn').classList.toggle('on', on);
};

// 键盘也能玩：M 星图 / L 日志 / R 报告 / Esc 关页
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') showMap();
  else if (k === 'l') showJournal();
  else if (k === 'r') showReport();
  else if (k === 'escape') el('overlay').classList.add('hide');
});

document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    sfx.tap();
    if (t.dataset.view === 'map') showMap();
    else if (t.dataset.view === 'log') showJournal();
    else if (t.dataset.view === 'report') showReport();
    else { hideMap(); briefing(); markTabs('deck'); }
  };
});
el('overlay-close').onclick = () => el('overlay').classList.add('hide');

// 紧急转换：防软锁的最后一道保险。星尘 10 → 燃料 4，随时可按，
// 只要玩家手里还有星尘，就永远不会被油耗锁死在半路上。
el('convert-btn').onclick = () => {
  if (S.dust < 10) { sfx.err(); speak('星尘不够 10 啦。先去任意星球扫描、做决定攒星尘，或者半价回访一颗已探索的星球。'); return; }
  S.dust -= 10; S.fuel = Math.min(140, S.fuel + 4);
  floatFx({ dust: -10, fuel: 4 });
  paintMeters(); sfx.ping();
  speak('紧急转换完成：星尘 −10，燃料 +4。脱困的路，永远留着一条。');
};

// 舷窗里漂移的星尘
el('dust').innerHTML = Array.from({ length: 26 }, (_, i) =>
  `<i style="left:${(i * 37) % 100}%;top:${(i * 53) % 100}%;animation-duration:${3 + (i % 5)}s"></i>`).join('');

// —— 截图 staging：用真实游戏状态摆出四张评审截图（?shot=cockpit|map|scan|report）——
function stage(name) {
  if (name === 'cockpit') { lookAt(null); briefing(); speak('船长糯米糍就位！六颗真实系外行星在星图上等着被点亮，先看简报，再出发。'); }
  else if (name === 'map') {
    const a = world('proxima');
    S.fuel = 102; S.dust = 23; S.samples = 1; S.ly = 4.24; S.day = 2;
    S.done = ['proxima']; S.path = ['proxima'];
    S.journal = [{ kind: 'discovery', no: a.no, cn: a.cn, en: a.en, ly: a.ly, rating: a.rating, verdict: a.verdict, facts: a.facts, diary: a.diary, gift: a.gift, pick: a.options[0].t, outcome: a.options[0].out }];
    briefing(); showMap();
  }
  else if (name === 'scan') {
    const a = world('proxima'); const b = world('trappist'); const c = world('cancri');
    S.fuel = 66; S.powder = 78; S.dust = 41; S.samples = 3; S.ly = 43.7; S.day = 4;
    S.done = ['proxima', 'trappist'];
    S.path = ['proxima', 'trappist'];
    S.journal = [a, b].map((w) => ({ kind: 'discovery', no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: w.options[0].t, outcome: w.options[0].out }));
    park(c, false); unveil(c); paintMeters();
    speak('扫描完成！巨蟹座 55 e，宜居度 ★☆☆☆☆——「仅适合铁板烧」。熔岩样本就在眼前，冒险捞还是绕飞，你定。');
  } else if (name === 'drift') {
    const a = world('proxima'); const b = world('trappist');
    S.fuel = 3; S.powder = 40; S.dust = 2; S.samples = 3; S.ly = 43.7; S.drifting = true;
    S.done = ['proxima', 'trappist'];
    S.journal = [a, b].map((w) => ({ kind: 'discovery', no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: w.options[0].t, outcome: w.options[0].out }));
    lookAt(b); paintMeters(); showReport(true);
    speak('燃料见底了。糯米糍号进入漂流模式——日志还在，星星还在。');
  } else if (name === 'report') {
    S.fuel = 28; S.powder = 60; S.dust = 92; S.samples = 12; S.ly = 2469.7; S.day = 78; S.modes = ['fast', 'eco', 'fast', 'fast', 'eco', 'fast']; S.fuelUsed = 96;
    S.done = WORLDS.map((w) => w.key);
    S.journal = WORLDS.map((w) => ({ no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: w.options[0].t, outcome: w.options[0].out }));
    lookAt(world('kepler452')); paintMeters(); showReport();
  } else { briefing(); }
  paintMeters();
}

if (shotMode) stage(shotMode); else { briefing(); paintMeters(); }
window.__shotReady = true;
