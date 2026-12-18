// Steps for cdp2c.cjs: the emulator picture keeps its height with the screen effects on (reported: "phosphor glow and scanline settings
// are changing height of image on 7800 emulator"). Builds a project (VCSGM_PATH, default tests/projects/bg_7800.vcsgm, a 7800 one; a
// 2600 one works too), then for no effects, scanlines and phosphor reads the emulator canvas: the first and the last row that is not
// black, as a share of the canvas's height. They should be the same with and without effects (the 6502.ts video driver drew the picture
// in a 4:3 box inside the canvas, so a 320x240 7800 frame came out shorter, with black bars).
const path = require('path');
module.exports = async ({send, evaluate, sleep, APP}) => {
  const project = process.env.VCSGM_PATH || path.join(__dirname, '..', 'projects', 'bg_7800.vcsgm');
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [project]});
  await sleep(4000);
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  await sleep(15000);
  const rows = `(() => {
    const canvas = document.getElementById('gopher2600-screen');
    const copy = document.createElement('canvas');
    copy.width = canvas.width; copy.height = canvas.height;
    copy.getContext('2d').drawImage(canvas, 0, 0);
    const data = copy.getContext('2d').getImageData(0, 0, copy.width, copy.height).data;
    const lit = (y) => { for (let x = 0; x < copy.width; x++) { const i = (y * copy.width + x) * 4; if (data[i] + data[i + 1] + data[i + 2] > 60) return true; } return false; };
    let first = -1; let last = -1;
    for (let y = 0; y < copy.height; y++) if (lit(y)) { if (first < 0) first = y; last = y; }
    const box = canvas.getBoundingClientRect();
    return JSON.stringify({canvas: copy.width + 'x' + copy.height, shown: Math.round(box.width) + 'x' + Math.round(box.height),
      first: (first / copy.height).toFixed(3), last: ((last + 1) / copy.height).toFixed(3)});
  })()`;
  for (const [name, settings] of [['none', {}], ['scanlines', {scanlines: 0.5}], ['phosphor', {phosphor: 0.5}], ['none again', {}]]) {
    await evaluate(`window.gopher2600.setEmulatorSettings(${JSON.stringify({phosphor: 0, scanlines: 0, gamma: 1, scalingMode: 'none', ...settings})})`);
    await sleep(3000);
    console.log(name, await evaluate(rows));
  }
};
