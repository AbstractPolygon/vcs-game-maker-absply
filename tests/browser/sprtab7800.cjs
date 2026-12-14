// Steps for cdp2c.cjs: loads a 7800 project (VCSGM_PATH) and opens the Sprites tab, expanding every animation, then prints what its 7800
// mode shows (the format, palette and width of each animation, the palettes and Draw colors under the toolbar, the colors of the frame
// editors' pixels) and saves a screenshot (SHOT). Page errors are printed by cdp2c.cjs.
const fs = require('fs');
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
  await send('Page.navigate', {url: APP + '#/player'});
  await sleep(4000);
  // (Every animation open.)
  await evaluate(`[...document.querySelectorAll('.animation-collapse-btn')].forEach((b) => { if (b.title.startsWith('Expand')) b.click(); })`);
  await sleep(2500);
  if (process.env.STEP_JS) {
    console.log('step', await evaluate(process.env.STEP_JS));
    await sleep(2000);
  }
  console.log('controls', await evaluate(`[...document.querySelectorAll('.animation-card')].map((card) => {
    const name = (card.querySelector('.animation-name-field input') || {}).value;
    const format = (card.querySelector('.animation-7800-controls .v-btn--active') || {}).textContent;
    const palette = (card.querySelector('.animation-7800-palette .v-select__selection') || {}).textContent;
    const width = (card.querySelector('.animation-7800-width span') || {}).textContent;
    return [name, format && format.trim(), palette && palette.trim(), width].join(' / ');
  }).join(' | ')`));
  console.log('palettes', await evaluate(`document.querySelectorAll('.palette-7800').length + ' palettes, ' + document.querySelectorAll('.palette-7800 .color-swatch-picker-dot').length + ' colors'`));
  console.log('draw', await evaluate(`[...document.querySelectorAll('.draw-value-7800')].map((d) => d.style.backgroundColor + (d.classList.contains('draw-value-7800-selected') ? '*' : '')).join(' ')`));
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  console.log('editors', await evaluate(`${ALL}.filter((v) => typeof v.hookTabHistory === 'function' && v.editor).map((v) => {
    const colors = new Map();
    v.editor.pixels.forEach((px) => colors.set(px.color, (colors.get(px.color) || 0) + 1));
    return v.width + 'x' + v.height + ' fg ' + v.fgColor + ' [' + [...colors.entries()].map(([c, n]) => c + ':' + n).join(' ') + '] values ' + JSON.stringify(v.getPixels()[0]);
  }).join('\\n')`));
  if (process.env.SHOT) {
    const shot = await send('Page.captureScreenshot', {format: 'png'});
    fs.writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
  }
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
