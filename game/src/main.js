// 糯米糍号 · 主逻辑
// 核心循环：看星图 → 算油耗 → 跃迁 → 扫描 → 三段式日志（档案/手记/评星）→ 做决定 → 解锁下一站。
// 评星不是装饰：高评星多给星尘，TRAPPIST-1e 的信标让后续航程打八折，熔岩星近轨会咬护盾，
// K2-18 b 是补给站，样本攒够 5 份才能校准去开普勒-452b 的远距跃迁。
import { WORLDS, FLEET_START, starsOf } from './data.js';
import { sfx } from './audio.js';

const el = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const shotMode = query.get('shot');

const S = {
  ...FLEET_START,
  done: [], journal: [], ly: 0, beacon: false, beacons: 0,
  here: null, picked: null,
};

const world = (key) => WORLDS.find((w) => w.key === key);
const price = (w) => Math.max(2, Math.round(w.cost * (S.beacon ? 0.8 : 1)));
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
  el('m-fuel-bar').style.width = `${Math.max(0, Math.min(100, S.fuel))}%`;
  el('m-powder-bar').style.width = `${Math.max(0, Math.min(100, S.powder))}%`;
  el('m-ly').textContent = S.ly.toLocaleString('en-US');
  const upcoming = WORLDS.find((w) => !S.done.includes(w.key));
  el('goal-text').textContent = S.done.length === WORLDS.length
    ? '考察完成！打开右边的考察报告看总结'
    : upcoming ? `前往 ${upcoming.cn}（${upcoming.ly} 光年 · 燃料 ${price(upcoming)}）` : '自由巡航';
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
    : `还差 ${Math.ceil(total - S.fuel)} 燃料：记得去 K2-18 b 补给，或先在 TRAPPIST-1e 立信标打八折`;
}

function lookAt(w, caption) {
  el('view-img').src = w ? w.pic : 'assets/earth.jpg';
  el('place-title').textContent = w ? `${w.cn} · ${w.en}` : '地球 · 出发港';
  el('place-note').textContent = caption || (w ? `NASA 公开影像/艺术概念图 · ${w.en}` : '舷窗实景：NASA 公开影像（本地离线包）');
}

function briefing() {
  el('console-title').textContent = '任务简报';
  el('console-body').innerHTML = `
    <p>从地球出发，点亮 <b>6 颗真实系外行星</b>。玩法一句话：看星图 → 算油 → 跃迁 → 扫描 → 写日志 → 做决定。</p>
    <div class="row"><span>航线</span><b>地球 → 比邻星 b → … → 开普勒-452b</b></div>
    <div class="row"><span>终局</span><b>S 级 · 开普勒-452b（1400 光年）</b></div>
    <div class="row"><span>解锁</span><b>样本 ≥ 5 才能校准远距跃迁</b></div>
    <p class="card-note">🧭 船长锦囊：K2-18 b 能补给，TRAPPIST-1e 的信标让后面全部航程省油 20%，巨蟹座 55 e 是高风险高回报。顺序不同，花费完全不同。</p>`;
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
  const pts = [{ x: 7, y: 80 }, ...WORLDS.map((w) => ({ x: w.pos[0], y: w.pos[1] }))];
  pts.slice(0, -1).forEach((a, i) => {
    const b = pts[i + 1]; const w = WORLDS[i];
    svg.innerHTML += `<line x1="${a.x * 10}" y1="${a.y * 5.6}" x2="${b.x * 10}" y2="${b.y * 5.6}"/>` +
      `<text x="${(a.x + b.x) * 5}" y="${(a.y + b.y) * 2.8 - 9}">⛽${price(w)}</text>`;
  });
  for (const w of WORLDS) {
    const btn = document.createElement('button');
    const visited = S.done.includes(w.key); const locked = !canGo(w);
    btn.className = 'planet-dot' + (visited ? ' done' : locked ? ' locked' : ' fresh');
    btn.style.left = w.pos[0] + '%'; btn.style.top = w.pos[1] + '%';
    btn.innerHTML = `<span class="orb" style="background:${visited ? '#a5dcba' : locked ? '#54678c' : '#f0aac2'}">${visited ? '✓' : locked ? '🔒' : ''}</span>` +
      `<b>${visited || !locked ? w.cn : '🔒 未知星球'}</b>` +
      `<small>${visited ? '✅ 已探索 · ' + w.ly + ' 光年' : locked ? w.hint + `（需样本 ${w.need}）` : w.hint + ' · ⛽' + price(w) + ' · ' + w.danger.split(' · ')[0]}</small>`;
    btn.onclick = () => fly(w);
    nodes.appendChild(btn);
  }
  el('console-title').textContent = '星图 · 航线与油耗';
  el('console-body').innerHTML = WORLDS.map((w) =>
    `<div class="row"><span>${S.done.includes(w.key) ? '✅' : canGo(w) ? '🪐' : '🔒'} ${w.cn}</span><b>${w.ly} 光年 · ⛽${price(w)}</b></div>`).join('') +
    '<p class="card-note">远跳贵油：开普勒两兄弟是大开销。先补给、先立信标，长途会轻松很多——顺序就是策略。</p>';
  el('console-btns').innerHTML = '<button id="go-back">↩ 回驾驶舱</button>';
  el('go-back').onclick = hideMap;
  speak('星图展开啦！油钱都标在虚线上了，先算油箱再点星球。');
}

function hideMap() {
  el('starmap').classList.add('hide');
  markTabs('deck');
}

function fly(w) {
  if (S.done.includes(w.key)) { park(w, true); return; }
  if (!canGo(w)) { sfx.err(); speak(`还飞不了：去 ${w.cn} 需要样本 ≥ ${w.need} 来校准远距跃迁。先在近处多采几份样本吧。`); return; }
  const cost = price(w);
  if (S.fuel < cost) { sfx.err(); speak('燃料不够啦！去 K2-18 b 融冰补给，或者回头看看哪条航线更省。'); return; }
  sfx.jump(); hideMap();
  const warp = el('warpfx');
  warp.innerHTML = '✦ 跃 迁 中 ✦' + Array.from({ length: 14 }, (_, i) =>
    `<i class="streak" style="top:${4 + i * 7}%;animation-delay:${(i % 5) * 0.09}s"></i>`).join('');
  warp.classList.remove('hide');
  el('window').classList.add('shaking');
  speak(`跃迁！目标 ${w.cn}，${w.ly} 光年，燃料 −${cost}。抓稳——星尘在往后跑！`);
  window.setTimeout(() => {
    warp.classList.add('hide');
    el('window').classList.remove('shaking');
    S.fuel -= cost; S.ly += w.ly;
    floatFx({ fuel: -cost });
    park(w, false); paintMeters();
  }, shotMode ? 80 : 1150);
}

function park(w, again) {
  S.here = w;
  lookAt(w);
  el('console-title').textContent = `${w.no} · ${again ? '再次抵达' : '抵达'}`;
  el('console-body').innerHTML = `<p>抵达前，它只有一条模糊线索：</p><p class="card-note">🔭 ${w.hint}</p>` +
    (again ? '<p>这颗星已经写进日志了，去星图选下一颗吧。</p>' : '<p>点「开始扫描」，揭晓它的真实档案、宜居度评星和船长手记。</p>');
  el('console-btns').innerHTML = again
    ? '<button class="main" id="go-map2">🗺 打开星图</button>'
    : '<button class="main" id="go-scan">🔍 开始扫描 SCAN</button><button id="go-map2">🗺 回星图</button>';
  el('go-map2').onclick = showMap;
  const scanBtn = el('go-scan'); if (scanBtn) scanBtn.onclick = () => runScan(w);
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
    <div class="big-stars">${starsOf(w.rating)}</div><span class="pill">${w.verdict.replace(/^[★☆]+\s*/, '')}</span>
    <div class="row"><span>距离</span><b>${w.ly} 光年</b></div>
    <div class="row"><span>大小</span><b>${w.size}</b></div>
    <div class="row"><span>温度</span><b>${w.temp}</b></div>
    <div class="row"><span>公转周期</span><b>${w.orbit}</b></div>
    <div class="row"><span>大气</span><b>${w.air}</b></div>
    <div class="row"><span>危险度</span><b>${w.danger}</b></div>
    <p style="margin-top:7px"><b>客观档案：</b>${w.facts}</p>
    <p class="card-note">🧑‍🚀 <b>船长手记：</b>${w.diary}</p>
    <p class="card-event">📡 <b>特殊事件：</b>${w.event}</p>
    <p class="card-risk">⚠ ${w.hazard}</p>
    <p style="margin-top:7px"><b>轮到你做决定：</b>每颗星球的选项都不一样，收益和代价都写在按钮上。红框的是高风险选项，得失都标出来了。</p>`;
  el('console-btns').innerHTML = w.options.map((o, i) =>
    `<button class="pick${o.gamble || (o.fx && o.fx.powder <= -20) ? ' risky' : ''}" data-pick="${i}">▶ ${o.t}<small>${o.d}</small></button>`).join('');
  document.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => settle(w, w.options[Number(b.dataset.pick)]); });
  sfx.win();
  speak(`扫描完成！${w.cn}，宜居度 ${starsOf(w.rating)}——「${w.verdict}」。档案和手记都写好了，就差你拍板。`);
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
  S.journal.push({ no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: opt.t, outcome: (gambled ? gambled : '') + out });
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

function showReport() {
  const best = [...S.journal].sort((a, b) => b.rating - a.rating)[0];
  const picks = S.journal.map(optOf).filter(Boolean);
  const risky = picks.filter((o) => o.gamble || (o.fx && o.fx.powder <= -20)).length;
  const beacons = picks.filter((o) => o.beacon).length;
  const medals = [];
  if (S.done.length === WORLDS.length) medals.push(['🌟', '全图点亮', '六颗星球全部写进日志']);
  if (S.samples >= 10) medals.push(['🧪', '样本大师', `采集样本 ${S.samples} 份`]);
  if (S.journal.length >= 5) medals.push(['🎁', '收藏家', `收藏柜摆满 ${S.journal.length} 件纪念品`]);
  if (risky >= 2) medals.push(['🔥', '冒险家', `做了 ${risky} 次高风险决定`]);
  if (S.fuel >= 30) medals.push(['⛽', '节油船长', `返航时还剩 ${Math.round(S.fuel)} 燃料`]);
  if (beacons >= 1) medals.push(['🛰', '信标工程师', `立了 ${beacons} 座信标`]);
  const captainLine = S.done.length < WORLDS.length
    ? '考察还没走完——报告先写到这里，剩下的星星等我们回来补上。'
    : risky >= 2
      ? '船长总结：你比本船长还敢赌，熔岩都敢伸手捞。很好，星辰大海就喜欢这样的人。'
      : S.fuel >= 30 && S.samples >= 10
        ? '船长总结：油没见底、样本塞满舱、表亲家也去过了。这一趟，本船长打满分。'
        : '船长总结：稳扎稳打，点亮了六颗星。糯米糍号的日志写满了，我们回家。';
  const route = ['地球', ...S.journal.map((j) => j.cn)].join(' → ');
  el('overlay-body').innerHTML = `<h2>🏆 《糯米糍号星际考察总结报告》</h2>
    <p>船长：糯米糍（粉色毛绒团子） · 飞船：糯米糍号 · 出发地：地球</p>
    <div class="summary"><div><b>${S.done.length} / 6</b>已探索星球</div><div><b>${S.ly.toLocaleString('en-US')}</b>总航行（光年）</div><div><b>${S.samples}</b>采集样本</div><div><b>${Math.round(S.dust)}</b>星尘结余</div></div>
    <p class="route-line">🧭 <b>你的航线：</b>${route}</p>
    <table><tr><th>星球</th><th>距离</th><th>宜居度</th><th>船长判语</th><th>你的决定</th></tr>
    ${S.journal.map((j) => `<tr><td>${j.cn}</td><td>${j.ly} 光年</td><td>${starsOf(j.rating)}</td><td>${j.verdict.replace(/^[★☆]+\s*/, '')}</td><td>${j.pick}</td></tr>`).join('')}</table>
    ${best ? `<div class="best-pick">🌟 <b>最宜居推荐 · 船长钦定：${best.cn}</b>（${starsOf(best.rating)}）<br>${best.diary}</div>` : ''}
    <p class="captain-line">🧑‍🚀 ${captainLine}</p>
    ${medals.length ? `<h3 class="report-h">🏅 本次远征勋章</h3><div class="medals">${medals.map((m) => `<div class="medal"><b>${m[0]} ${m[1]}</b><small>${m[2]}</small></div>`).join('')}</div>` : ''}
    ${S.journal.length ? `<h3 class="report-h">🎁 船长收藏柜</h3><div class="shelf">${S.journal.map((j) => `<span>🎁 ${j.gift}<small>${j.cn}</small></span>`).join('')}</div>` : ''}
    <p style="margin-top:10px">数据来源：NASA Exoplanet Archive 与 NASA 公开影像（图片已打包进游戏本地，离线可用）。本报告按你这一局的航线与决定生成，可截图留念。</p>`;
  el('overlay').classList.remove('hide');
}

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

// 舷窗里漂移的星尘
el('dust').innerHTML = Array.from({ length: 26 }, (_, i) =>
  `<i style="left:${(i * 37) % 100}%;top:${(i * 53) % 100}%;animation-duration:${3 + (i % 5)}s"></i>`).join('');

// —— 截图 staging：用真实游戏状态摆出四张评审截图（?shot=cockpit|map|scan|report）——
function stage(name) {
  if (name === 'cockpit') { lookAt(null); briefing(); speak('船长糯米糍就位！六颗真实系外行星在星图上等着被点亮，先看简报，再出发。'); }
  else if (name === 'map') { briefing(); showMap(); }
  else if (name === 'scan') {
    const a = world('proxima'); const b = world('trappist'); const c = world('cancri');
    S.fuel = 66; S.powder = 78; S.dust = 41; S.samples = 3; S.ly = 43.7;
    S.done = ['proxima', 'trappist'];
    S.journal = [a, b].map((w) => ({ no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: w.options[0].t, outcome: w.options[0].out }));
    park(c, false); unveil(c); paintMeters();
    speak('扫描完成！巨蟹座 55 e，宜居度 ★☆☆☆☆——「仅适合铁板烧」。熔岩样本就在眼前，冒险捞还是绕飞，你定。');
  } else if (name === 'report') {
    S.fuel = 28; S.powder = 60; S.dust = 92; S.samples = 12; S.ly = 2469.7;
    S.done = WORLDS.map((w) => w.key);
    S.journal = WORLDS.map((w) => ({ no: w.no, cn: w.cn, en: w.en, ly: w.ly, rating: w.rating, verdict: w.verdict, facts: w.facts, diary: w.diary, gift: w.gift, pick: w.options[0].t, outcome: w.options[0].out }));
    lookAt(world('kepler452')); paintMeters(); showReport();
  } else { briefing(); }
  paintMeters();
}

if (shotMode) stage(shotMode); else { briefing(); paintMeters(); }
window.__shotReady = true;
