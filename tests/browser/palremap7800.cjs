// Steps for cdp2c.cjs (palremap7800): what is drawn in palettes moved gets their new numbers (asked 2026-12-21). From palmove7800.cjs:
// rearranging the second console's palettes on the Playfield tab (bg_7800.vcsgm, tests/projects/mkbg7800.cjs: tile 1
// in palette 0 makes the map's walls). With no background selected, P0's card is dragged onto the right half of P3's (synthetic drag
// events): the project's palettes go P1 P2 P3 P0 P4..., the walls (still palette 0) show what was P1's color 1, then Undo puts them back.
// Then with background 1's card selected, P2 dragged onto the left half of P0: the background's order alone (its palettes7800), the
// project's stays; Undo again.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./palmove7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const vmOf = (name) => `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === '${name}')`;
  // (A drag of palette card `from` dropped on the left or right half of card `to`, in the main row.)
  const drag = (from, to, side) => evaluate(`(() => {
    const cards = [...document.querySelector('.graphic-editor-toolbar .palettes-7800-row').querySelectorAll('.palette-7800')];
    const data = new DataTransfer();
    const at = (el, right) => { const r = el.getBoundingClientRect(); return {clientX: r.left + r.width * (right ? 0.75 : 0.25), clientY: r.top + r.height / 2}; };
    const fire = (el, type, right) => el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: data, ...at(el, right)}));
    fire(cards[${from}], 'dragstart', false);
    fire(cards[${to}], 'dragover', ${side === 'after'});
    fire(cards[${to}], 'drop', ${side === 'after'});
    fire(cards[${from}], 'dragend', false);
    return true;
  })()`);
  const report = async (label) => {
    console.log(label, await evaluate(`JSON.stringify((() => {
      const vm = ${vmOf('Background7800Editor')};
      const shown = [...document.querySelector('.graphic-editor-toolbar .palettes-7800-row').querySelectorAll('.palette-7800')]
          .map((card) => getComputedStyle(card.querySelector('.color-swatch-picker-dot')).backgroundColor);
      const c = document.querySelector('.tile-map-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const m = new Map();
      for (let i = 0; i < d.length; i += 4) { const k = [d[i], d[i + 1], d[i + 2]].join(','); m.set(k, (m.get(k) || 0) + 1); }
      return {project: JSON.stringify(${vmOf('Palettes7800')}.palettes), background1: JSON.stringify(vm.backgrounds[0].palettes7800 || null),
        cardsColor1: shown.join(' | '), mapTop: [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ':' + v).join(' ')};
    })())`));
  };
  const undo = async () => console.log('undo', await evaluate(`(() => { try { const t = ${vmOf('Background7800Editor')}.$refs.graphicToolbar;
    const can = t.reorderCanUndo; t.handleUndo(); return 'can ' + can + ' after ' + t.reorderCanUndo; } catch (e) { return String(e); } })()`));
  const stored = () => evaluate(`JSON.stringify((() => {
    const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const a = JSON.parse(localStorage.getItem('vcs-game-maker.playerAnimations') || 'null');
    const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration'));
    return {tiles: b.tiles7800.map((t) => [t.palette7800, t.palette7800Top, t.palette7800Bottom].join('/')).join(' '),
      sprites: a && a.animations ? a.animations.map((x) => x.palette7800 + '[' + (x.frames || []).map((f) => f.palette7800).join(',') + ']').join(' ') : null,
      score: c.scorePalette7800, text: c.textPalette7800};
  })())`);
  console.log('stored start', await stored());
  await drag(0, 3, 'after');
  await sleep(800);
  await report('P0 after P3');
  console.log('stored moved', await stored());
  await undo();
  await sleep(800);
  console.log('stored undone', await stored());
  await report('undone');
};
