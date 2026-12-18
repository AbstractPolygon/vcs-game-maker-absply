// Steps for cdp2c.cjs: loads a project (VCSGM_PATH; a second console one, or a 2600 one to see Set height kept) and opens the Sprites
// tab, selects the first animation and opens the toolbar's Set size (Set height on the 2600) dialog: prints its button title, icon,
// dialog title and sliders, and that the cards have no width buttons. Then sets 12 x 10 (scaled when SCALE=1), prints every frame's
// size, undoes it and prints them again.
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
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const EDITOR = `${ALL}.find((v) => typeof v.handleUnifiedSetHeight === 'function')`;
  const sizes = `(() => { const e = ${EDITOR}; return e.selectedAnimation.frames.map((f) => f.pixels[0].length + 'x' + f.pixels.length).join(' ') + ' row0 ' + JSON.stringify(e.selectedAnimation.frames[0].pixels[0]); })()`;
  console.log('width buttons on cards', await evaluate(`document.querySelectorAll('.animation-7800-width').length`));
  await evaluate(`document.querySelector('.animation-card').click()`);
  await sleep(800);
  console.log('before', await evaluate(sizes));
  const button = `document.querySelector('.unified-toolbar-height-btn')`;
  console.log('button', await evaluate(`${button}.title + ' / ' + ${button}.querySelector('.v-icon').className.match(/mdi-[a-z-]+/)[0]`));
  await evaluate(`${button}.click()`);
  await sleep(1000);
  console.log('dialog', await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); return d.querySelector('.v-list-item__title').textContent.trim() + ' | sliders ' + [...d.querySelectorAll('.v-slider')].map((s) => s.closest('.v-input').querySelector('label').textContent).join(',') + ' | buttons ' + [...d.querySelectorAll('.v-card__actions .v-btn')].map((b) => b.textContent.trim()).join(','); })()`));
  console.log('prefilled', await evaluate(`(() => { const e = ${EDITOR}; return e.widthMenuValue + ' x ' + e.heightMenuValue; })()`));
  await evaluate(`(() => { const e = ${EDITOR}; e.widthMenuValue = 12; e.heightMenuValue = 10; e.heightMenuScaleContents = ${process.env.SCALE === '1'}; })()`);
  await sleep(300);
  await evaluate(`[...[...document.querySelectorAll('.v-dialog--active')].pop().querySelectorAll('.v-card__actions .v-btn')].pop().click()`);
  await sleep(1000);
  console.log('after', await evaluate(sizes));
  await evaluate(`document.querySelector('.unified-toolbar-undo-btn, [title^="Undo"]').click()`);
  await sleep(1000);
  console.log('undone', await evaluate(sizes));
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
