// Steps for cdp2c.cjs: loads VCSGM_PATH, builds it (Update ROM), lets it run, then presses the emulator's full screen button with a real
// mouse click (a user gesture) and prints, before and after: the full screen element, the canvas's size and CSS box, and how many of a
// grid of 32 by 7 sample pixels are not black. Works for either console. FAKE=1 then tells the page the container is full screen (headless Chrome shows nothing full screen).
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./fullscreen.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  await sleep(+(process.env.WAIT || 15000));
  const state = () => evaluate(`(() => { const c = document.getElementById('gopher2600-screen'); if (!c) return 'no canvas';
    const r = c.getBoundingClientRect(); const ctx = c.getContext('2d'); let lit = 0;
    for (let j = 1; j < 8; j++) for (let i = 0; i < 32; i++) { const p = ctx.getImageData(Math.floor(c.width * i / 32), Math.floor(c.height * j / 8), 1, 1).data; if (p[0] + p[1] + p[2] > 0) lit++; }
    return JSON.stringify({fs: document.fullscreenElement && document.fullscreenElement.id, size: [c.width, c.height], box: [r.width, r.height].map(Math.round),
      display: getComputedStyle(c).display, lit, inContainer: !!c.closest('#gopher2600-target-container')}); })()`);
  console.log('before', await state());
  const [x, y] = JSON.parse(await evaluate(`(() => { const b = document.querySelector('.emulator-fullscreen-btn'); const r = b.getBoundingClientRect();
    return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
  console.log('under the button', await evaluate(`(() => { const e = document.elementFromPoint(${x}, ${y}); const b = document.querySelector('.emulator-fullscreen-btn');
    return (e ? (e.closest('.emulator-fullscreen-btn') ? 'the button' : e.tagName + '.' + String(e.className).slice(0, 60)) : 'nothing') + ' visible=' + (b.offsetParent !== null); })()`));
  await evaluate(`(() => { window.__fsLog = []; const c = document.getElementById('gopher2600-target-container'); const f = c.requestFullscreen.bind(c);
    c.requestFullscreen = (...a) => { window.__fsLog.push('requested'); return f(...a).then(() => window.__fsLog.push('ok'), (e) => { window.__fsLog.push('failed ' + e.message); throw e; }); }; return 1; })()`);
  await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1});
  await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0});
  await sleep(3000);
  console.log('after', await state(), await evaluate('JSON.stringify(window.__fsLog)'));
  // (Headless Chrome shows nothing full screen: with FAKE set, the page is told the container is, so the frames take the full screen way.)
  if (process.env.FAKE) {
    await evaluate(`(() => { const c = document.getElementById('gopher2600-target-container');
      Object.defineProperty(document, 'fullscreenElement', {configurable: true, get: () => c}); document.dispatchEvent(new Event('fullscreenchange')); return 1; })()`);
    await sleep(3000);
    console.log('fake full screen', await state());
  }
};
