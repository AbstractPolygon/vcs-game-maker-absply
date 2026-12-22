// Steps for cdp2c.cjs (picremap7800): on the Pictures tab of a second console project, the first palette card is dragged onto the
// right half of the second (synthetic drag events, as palmove7800.cjs), then Undo. Prints the stored pictures' palettes, the title's
// palettes and the title cards' groups before, after and after Undo, and the colors the first picture's editor shows.
// usage (from tests/browser): VCSGM_PATH=.../pictures_7800.vcsgm [FROM=0 TO=1] STEPS=./picremap7800.cjs node cdp2c.cjs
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
  await evaluate(`location.hash = '#/pictures'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.palettes-7800-row .palette-7800')`)) break;
  }
  await sleep(1500);
  const from = Number(process.env.FROM || 0);
  const to = Number(process.env.TO || 1);
  const drag = () => evaluate(`(() => {
    const cards = [...document.querySelector('.palettes-7800-row').querySelectorAll('.palette-7800')];
    const data = new DataTransfer();
    const at = (el, right) => { const r = el.getBoundingClientRect(); return {clientX: r.left + r.width * (right ? 0.75 : 0.25), clientY: r.top + r.height / 2}; };
    const fire = (el, type, right) => el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: data, ...at(el, right)}));
    fire(cards[${from}], 'dragstart', false);
    fire(cards[${to}], 'dragover', true);
    fire(cards[${to}], 'drop', true);
    fire(cards[${from}], 'dragend', false);
    return cards.length;
  })()`);
  const stored = () => evaluate(`JSON.stringify((() => {
    const p = JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800') || 'null');
    const t = JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen') || 'null');
    const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration') || '{}');
    const shown = [...document.querySelectorAll('.palettes-7800-row .palette-7800')]
      .map((card) => [...card.querySelectorAll('.color-swatch-picker-dot')].map((d) => getComputedStyle(d).backgroundColor).join(',')).slice(0, 4);
    const counts = (x) => { const m = {}; ((x.frames && x.frames[0] ? x.frames[0].pixels : x.pixels) || []).flat().forEach((v) => { m[v] = (m[v] || 0) + 1; });
      const rows = (x.frames && x.frames[0] ? x.frames[0].pixels : x.pixels) || [];
      return [...new Set(rows.flat())].slice(0, 12).join(',') + ' row0 ' + (rows[0] || []).filter((v, i) => i % 8 === 0).join(','); };
    return {pictures: p && p.pictures ? p.pictures.map((x) => x.format7800 + ':' + x.palette7800 + ' ' + counts(x)).join(' ') : null,
      titlePalettes: t && t.palettes7800 ? JSON.stringify(t.palettes7800) : null,
      cards: t && t.screens ? t.screens.map((s) => (s.cards || []).map((k) => k.paletteGroup7800).join(',')).join(' | ') : null,
      titleSetting: c.titlePalettes7800, shown};
  })())`);
  console.log('start', await stored());
  console.log('cards', await drag());
  await sleep(1000);
  console.log('moved', await stored());
  console.log('undo', await evaluate(`(() => { try { const vm = document.querySelector('.graphic-editor-toolbar').__vue__; const can = vm.reorderCanUndo; vm.handleUndo();
    return 'can ' + can; } catch (e) { return String(e); } })()`));
  await sleep(1000);
  console.log('undone', await stored());
};
