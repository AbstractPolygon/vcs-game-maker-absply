// The mouse over the second console's picture drives the controllers the program reads (asked 2026-12-17: mouse emulation). Loads
// VCSGM_PATH (tests/projects/control_7800.vcsgm: paddles in the left port, read as pa and pb; an ST mouse in the right one, its X read
// as mx), builds it, and checks: the page told the worker what is plugged in ({0: paddle, 1: stmouse}); real mouse moves over the canvas
// (CDP Input.dispatchMouseEvent) go to the worker as 'pointer' messages; and the game's variables follow them (read from the worker's RAM
// with its peek call: pa large at the right, small at the left; mx up a step a pixel moved right, and back). SYM is the build's symbol file for the
// addresses (tests/browser/build7800.cjs writes it; pa, pb, mx). Prints PASS or FAIL lines.
// BACKEND7800=test7800 runs it on the second 7800 emulator (the Emulator Settings' Emulator for 7800 projects). DEBUG=1 also turns the
// debug info on and checks it is shown over the picture with the 7800's lines (Scanlines, CPU busy, Maria DMA) and the variables.
module.exports = async ({send, evaluate, sleep, APP, fs}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  const symbols = {};
  fs.readFileSync(process.env.SYM, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^(\S+)\s+([0-9a-f]{4})/i.exec(line);
    if (m) symbols[m[1]] = parseInt(m[2], 16);
  });
  const addresses = ['pa', 'pb', 'mx'].map((name) => symbols[name]);
  const settings = {...(process.env.BACKEND7800 ? {backend7800: process.env.BACKEND7800} : {}),
    ...(process.env.DEBUG ? {debugOverlay: true} : {})};
  // (Every worker the page starts records the messages it is sent and the answers to peek.)
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.emulatorSettings', JSON.stringify(${JSON.stringify(settings)})); }
    window.__sent = []; window.__peek = null; window.__workers = [];
    const BaseWorker = window.Worker;
    window.Worker = class extends BaseWorker {
      constructor(...args) {
        super(...args);
        window.__workers.push(this);
        this.addEventListener('message', (event) => { if (event.data && event.data.type === 'peek') window.__peek = event.data.values; });
      }
      postMessage(message, transfer) {
        if (message && (message.type === 'pointer' || (message.type === 'call' && message.name === 'setControllers'))) window.__sent.push(message);
        return super.postMessage(message, transfer);
      }
    };`});
  await send('Page.navigate', {url: APP + '#/project'});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`(() => { const b = ${buttonWith('/update rom/i')}; if (b) b.click(); return 1; })()`);
  for (let i = 0; i < 90; i++) {
    await sleep(1000); if (await evaluate(`/Built a|failed/i.test(document.body.innerText)`)) break;
  }
  await sleep(3000);
  const plugged = await evaluate(`JSON.stringify((window.__sent.filter((m) => m.type === 'call').pop() || {}).args)`);
  ok('setControllers', plugged === JSON.stringify([{0: 'paddle', 1: 'stmouse'}]), plugged);
  const rect = await evaluate(`(() => { const r = (document.getElementById('gopher2600-screen') || window.gopher2600ScreenElement).getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; })()`);
  ok('canvas shown', rect.w > 50 && rect.h > 50, JSON.stringify(rect));
  const peek = async () => {
    await evaluate(`(() => { window.__peek = null; window.__workers[window.__workers.length - 1].postMessage({type: 'call', name: 'peek', args: [${JSON.stringify(addresses)}, 1]}); return 1; })()`);
    for (let i = 0; i < 20; i++) {
      await sleep(100); const v = await evaluate('window.__peek'); if (v) return v;
    }
    return null;
  };
  const move = async (fx, fy) => send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: rect.x + rect.w * fx, y: rect.y + rect.h * fy});
  // (Across the picture in small moves, to the right edge.)
  await move(0.05, 0.5);
  for (let i = 1; i <= 20; i++) await move(0.05 + i * 0.045, 0.5);
  await sleep(1000);
  const right = await peek();
  const pointers = await evaluate(`window.__sent.filter((m) => m.type === 'pointer').length`);
  const last = await evaluate(`JSON.stringify(window.__sent.filter((m) => m.type === 'pointer').pop())`);
  ok('pointer messages', pointers >= 20, `${pointers} last ${last}`);
  ok('paddle right', right && right[0] > 130, JSON.stringify(right));
  // (0.9 of the picture across is 144 of the 160 pixels: a step a pixel.)
  ok('mouse moved right', right && Math.abs(right[2] - 144) <= 8, JSON.stringify(right));
  for (let i = 19; i >= 0; i--) await move(0.05 + i * 0.045, 0.5);
  await sleep(1000);
  const left = await peek();
  ok('paddle left', left && left[0] < 30, JSON.stringify(left));
  ok('mouse back', left && (left[2] <= 8 || left[2] >= 248), JSON.stringify({right, left}));
  if (process.env.DEBUG) {
    // (The variables, chosen with the Debug settings' checkboxes: opening a project clears the choice.)
    await evaluate(`(() => { const find = (vm) => (vm.$options.name === 'DebugSettingsDialog' ? vm : vm.$children.map(find).find(Boolean));
      const dialog = find((document.querySelector('[data-app]') || document.body.firstElementChild).__vue__.$root);
      dialog.handleToggle('pa', true); dialog.handleToggle('mx', true); return 1; })()`);
    await sleep(1500);
    const overlay = await evaluate(`(() => { const o = document.querySelector('.emulator-debug-overlay'); return o ? o.innerText : ''; })()`);
    ok('debug info shown', /PC \$[0-9A-F]{4}/.test(overlay) && /Scanlines \d+\s+Frame \d+/.test(overlay) &&
      /CPU busy \d+ of \d+ cycles\/frame/.test(overlay) && /Maria DMA \d+ cycles\/frame/.test(overlay), JSON.stringify(overlay));
    ok('debug variables', /\bpa\s+7 \(\$07\)[\s\S]*\bmx\s+1 \(\$01\)/.test(overlay), JSON.stringify(overlay));
  }
};
