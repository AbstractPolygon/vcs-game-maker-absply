// The keypads of the second console in the app's emulator (asked 2026-12-22: "yes add keypad to 7800"). Loads VCSGM_PATH
// (tests/projects/keypad_7800.vcsgm: k0 and k1 the key held on keypads 0 and 1, c5 the frames keypad 0's 5 is held, a1 the frames a key
// of keypad 1 is held), builds it, and checks: the page told the worker both ports are keypads ({0: keypad, 1: keypad}); real key
// presses (CDP Input.dispatchKeyEvent) of the default keypad keys reach the game: W (keypad 0's 5) sets k0 to 5 and counts c5, Numpad 7
// (keypad 1's 1) sets k1 to 1, and letting go puts them back to 0. SYM is the build's symbol file (tests/browser/build7800.cjs writes
// it). Prints PASS or FAIL lines. BACKEND7800=test7800 runs it on the second 7800 emulator.
module.exports = async ({send, evaluate, sleep, APP, fs}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  const symbols = {};
  fs.readFileSync(process.env.SYM, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^(\S+)\s+([0-9a-f]{4})/i.exec(line);
    if (m) symbols[m[1]] = parseInt(m[2], 16);
  });
  const addresses = ['k0', 'k1', 'c5', 'a1'].map((name) => symbols[name]);
  const settings = process.env.BACKEND7800 ? {backend7800: process.env.BACKEND7800} : {};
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
        if (message && (message.type === 'key' || (message.type === 'call' && message.name === 'setControllers'))) window.__sent.push(message);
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
  ok('setControllers', plugged === JSON.stringify([{0: 'keypad', 1: 'keypad'}]), plugged);
  await evaluate('(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return 1; })()');
  const peek = async () => {
    await evaluate(`(() => { window.__peek = null; window.__workers[window.__workers.length - 1].postMessage({type: 'call', name: 'peek', args: [${JSON.stringify(addresses)}, 1]}); return 1; })()`);
    for (let i = 0; i < 20; i++) {
      await sleep(100); const v = await evaluate('window.__peek'); if (v) return v;
    }
    return null;
  };
  const key = (type, code, keyName, keyCode) => send('Input.dispatchKeyEvent', {type, code, key: keyName, windowsVirtualKeyCode: keyCode});
  const before = await peek();
  await key('keyDown', 'KeyW', 'w', 87);
  await sleep(1000);
  const held = await peek();
  await key('keyUp', 'KeyW', 'w', 87);
  await sleep(500);
  const let0 = await peek();
  ok('keypad 0 key 5 held', held && held[0] === 5 && held[2] - before[2] > 20, JSON.stringify({before, held}));
  await sleep(500);
  const later = await peek();
  // (Let go: no key, and c5 stops counting.)
  ok('keypad 0 let go', let0 && later && let0[0] === 0 && later[2] === let0[2], JSON.stringify({let0, later}));
  await key('keyDown', 'Numpad7', '7', 103);
  await sleep(1000);
  const held1 = await peek();
  await key('keyUp', 'Numpad7', '7', 103);
  await sleep(500);
  const let1 = await peek();
  ok('keypad 1 key 1 held', held1 && held1[1] === 1 && held1[3] > 20, JSON.stringify(held1));
  ok('keypad 1 let go', let1 && let1[1] === 0, JSON.stringify(let1));
  const keys = await evaluate(`window.__sent.filter((m) => m.type === 'key').map((m) => m.code + (m.down ? '+' : '-')).join(' ')`);
  ok('keys forwarded', keys === 'KeyW+ KeyW- Numpad7+ Numpad7-', keys);
};
