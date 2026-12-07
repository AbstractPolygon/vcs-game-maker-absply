// Steps for cdp2c.cjs: opens VCSGM_PATH, times the Music tab opening, then plays the song shown (Play song, or the first play button) for
// PLAYMS ms (4000) under the CPU profiler: the frames the page drew in that time, the longest gap between two frames, and the functions
// with the most time. Then clicks through the pattern list (PATTERNS=1) timing each switch. PROFOUT= writes the profile.
const P = require('../lib/paths.cjs');
const fs = require('fs');
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  // The time from the route change to the piano roll's cells being in the page.
  await evaluate("location.hash = '#/music'");
  await sleep(3000);
  // Opens the Sequencer, then the Pattern Editor: the time from the click to its cells being drawn.
  const expand = (title) => evaluate(`new Promise((resolve) => {
    const header = [...document.querySelectorAll('*')].find((e) => e.children.length < 4 && e.textContent.trim() === '${title}');
    if (!header) { resolve({ms: -1, missing: '${title}'}); return; }
    const before = document.querySelectorAll('.piano-roll-cell').length;
    const t0 = performance.now();
    header.click();
    const check = () => {
      const cells = document.querySelectorAll('.piano-roll-cell').length;
      if (cells > before) requestAnimationFrame(() => resolve({ms: Math.round(performance.now() - t0), cells, nodes: document.querySelectorAll('*').length}));
      else if (performance.now() - t0 > 20000) resolve({ms: -1, cells: 0});
      else setTimeout(check, 5);
    };
    setTimeout(check, 0);
  })`);
  console.log('sequencer', JSON.stringify(await expand('Sequencer')));
  await sleep(1500);
  console.log('pattern editor', JSON.stringify(await expand('Pattern Editor')));
  await sleep(2000);
  // The row labels at the top, middle and bottom of the piano roll's view (it opens with middle C in the middle; only the rows in view
  // and some around them are drawn, so a "-" is a place in view with no row drawn), and the rows drawn.
  const rollView = `(() => { const s = [...document.querySelectorAll('.piano-roll-scroll')].find((e) => e.offsetParent);
    if (!s) return 'no roll'; const r = s.getBoundingClientRect(); const head = s.querySelector('.piano-roll-step-header').offsetHeight;
    const rows = [...s.querySelectorAll('.piano-roll-row')];
    const at = (y) => { const row = rows.find((e) => { const b = e.getBoundingClientRect(); return b.top <= y && b.bottom > y; });
      return row ? row.querySelector('.piano-roll-label').textContent.trim() : '-'; };
    return 'scrollTop ' + Math.round(s.scrollTop) + ' of ' + (s.scrollHeight - s.clientHeight) + ', rows ' + at(r.top + head + 2) + ' / ' +
      at(r.top + r.height / 2) + ' / ' + at(r.bottom - 22) + ', rows drawn ' + rows.length + ', cells ' + s.querySelectorAll('.piano-roll-cell').length; })()`;
  console.log('roll opens at', await evaluate(rollView), '; volume numbers', await evaluate("document.querySelectorAll('.piano-roll-volume-value').length"));
  if (process.env.SCROLLS) {
    // Scrolls the roll to the top, the bottom and back to the middle, a frame or two after each.
    for (const where of ['0', 's.scrollHeight', 's.scrollHeight / 2', '300', '320']) {
      const t0 = Date.now();
      await evaluate(`new Promise((resolve) => { const s = [...document.querySelectorAll('.piano-roll-scroll')].find((e) => e.offsetParent);
        s.scrollTop = ${where}; requestAnimationFrame(() => requestAnimationFrame(resolve)); })`);
      console.log(`scrolled to ${where}:`, await evaluate(rollView), `(${Date.now() - t0} ms)`);
    }
  }
  if (process.env.SHOT) {
    await evaluate("(() => { const h = [...document.querySelectorAll('*')].find((e) => e.children.length < 4 && e.textContent.trim() === 'Instruments'); if (h) h.click(); })()");
    await sleep(1000);
    await send('Emulation.setDeviceMetricsOverride', {width: 1920, height: +process.env.SHOT, deviceScaleFactor: 1, mobile: false});
    await sleep(1500);
  }
  { const shot = await send('Page.captureScreenshot', {format: 'png'}); fs.writeFileSync(P.OUT + '/music_tab.png', Buffer.from(shot.result.data, 'base64')); }
  // HOVER=1: the mouse over a cell of the row in the middle of the view: the hover box (where a click puts a note) and the cell, top and left.
  if (process.env.HOVER) {
    const cell = await evaluate(`(() => { const s = [...document.querySelectorAll('.piano-roll-scroll')].find((e) => e.offsetParent);
      const r = s.getBoundingClientRect(); const y = r.top + r.height / 2;
      const row = [...s.querySelectorAll('.piano-roll-row')].find((e) => { const b = e.getBoundingClientRect(); return b.top <= y && b.bottom > y; });
      const element = row.querySelectorAll('.piano-roll-cell')[3]; element.scrollIntoView({block: 'center'}); const c = element.getBoundingClientRect();
      return {x: c.left + 3, y: c.top + c.height / 2, top: Math.round(c.top), left: Math.round(c.left), label: row.querySelector('.piano-roll-label').textContent.trim()}; })()`);
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: cell.x, y: cell.y});
    await sleep(300);
    const box = await evaluate(`(() => { const o = [...document.querySelectorAll('.piano-roll-hover-preview')].find((e) => e.offsetParent);
      if (!o) return 'no box shown'; const b = o.getBoundingClientRect(); return {top: Math.round(b.top), left: Math.round(b.left)}; })()`);
    console.log('hover on', cell.label, 'cell', JSON.stringify({top: cell.top, left: cell.left}), 'box', JSON.stringify(box));
  }
  // A real mouse press on the tab's title first (CLICKFIRST=1): the tab makes the audio context on the first press, so Play does not.
  // (A click from a script has no press.)
  if (process.env.CLICKFIRST) {
    const at = await evaluate(`(() => { const t = [...document.querySelectorAll('.v-card__title')].find((e) => /^Music/.test(e.textContent.trim()));
      const b = t.getBoundingClientRect(); return {x: b.left + 5, y: b.top + 5}; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', {type, x: at.x, y: at.y, button: 'left', clickCount: 1});
    await sleep(500);
  }
  // Frame times while playing.
  await evaluate(`window.__frames = []; (function f(t) { window.__frames.push(t); if (window.__frames.length < 100000) requestAnimationFrame(f); })(performance.now())`);
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', {interval: 200});
  await send('Profiler.start');
  const played = await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('button')];
    const b = buttons.find((x) => /play song/i.test(x.textContent + ' ' + (x.title || '') + ' ' + (x.getAttribute('aria-label') || ''))) ||
      buttons.find((x) => x.querySelector('.mdi-play'));
    if (!b) return 'no play button';
    window.__frames = [performance.now()];
    b.click();
    return (b.textContent.trim() || b.title || 'play').slice(0, 40);
  })()`);
  const playMs = +(process.env.PLAYMS || 4000);
  await sleep(playMs);
  const prof = await send('Profiler.stop');
  const frames = await evaluate(`(() => { const f = window.__frames; const gaps = f.slice(1).map((t, i) => t - f[i]); gaps.sort((a, b) => b - a);
    return {count: f.length, worst: gaps.slice(0, 5).map((g) => Math.round(g)), over50: gaps.filter((g) => g > 50).length}; })()`);
  console.log('play', played, playMs, 'ms:', JSON.stringify(frames));
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.querySelector('.mdi-stop') || /stop/i.test(x.title || '')); if (b) b.click(); })()`);
  const nodes = prof.result.profile.nodes; const samples = prof.result.profile.samples; const deltas = prof.result.profile.timeDeltas;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const self = new Map();
  let total = 0;
  samples.forEach((id, i) => {
    const n = byId.get(id);
    const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + (deltas[i] || 0));
    if (!/^\((idle|program|garbage collector)\)/.test(n.callFrame.functionName)) total += deltas[i] || 0;
  });
  console.log('busy ms (not idle)', (total / 1000).toFixed(0));
  [...self.entries()].filter(([k]) => !/^\(idle\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, +(process.env.TOP || 20))
      .forEach(([k, v]) => console.log((v / 1000).toFixed(1) + 'ms', k));
  if (process.env.PROFOUT) fs.writeFileSync(process.env.PROFOUT, JSON.stringify(prof.result.profile));
  if (process.env.PATTERNS) {
    await sleep(1000);
    const switches = await evaluate(`(async () => {
      const out = [];
      const items = () => [...document.querySelectorAll('.playlist-clip')];
      const list = items().slice(0, 6);
      for (let i = 0; i < list.length; i++) {
        const t0 = performance.now();
        items()[i].click();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        out.push(Math.round(performance.now() - t0));
      }
      return out;
    })()`);
    console.log('clip clicks ms', JSON.stringify(switches));
  }
  console.log('to', P.OUT);
};
