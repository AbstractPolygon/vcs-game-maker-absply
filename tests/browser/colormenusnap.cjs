// Steps for cdp2c.cjs: opens VCSGM_PATH (or the default project), goes to ROUTE (default background), opens the cards, then opens each color
// menu it finds (a playfield row's strip, the graphic toolbar's row color, the quick colors' add button, a color swatch picker) with real
// mouse clicks, hovers its third color and writes the layout and styles of the menu's card, grids and cells to SNAP (JSON), one entry a menu.
// Class names are left out, so a renamed class compares equal. PICK=1 also clicks that color and prints what changed. Compare two runs with: diff <(node -e ...) or by eye.
// usage (from tests/browser): [VCSGM_PATH=...] [ROUTE=background] SNAP=C:/tmp/snap/cm.json STEPS=./colormenusnap.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP, fs}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await send('Page.navigate', {url: APP + '#/' + (process.env.ROUTE || 'background')});
  await sleep(6000);
  for (let i = 0; i < 5; i++) {
    await evaluate('[...document.querySelectorAll(\'.v-icon.mdi-chevron-right\')].forEach((i) => { const b = i.closest(\'.card-collapse-btn\'); if (b) b.click(); })');
    await sleep(800);
  }
  const mouse = async (type, x, y) => send('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1,
    buttons: type === 'mousePressed' ? 1 : 0});
  const centerOf = async (expr) => JSON.parse(await evaluate(`(() => { const e = ${expr}; if (!e) return 'null'; e.scrollIntoView({block: 'center'});
    const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
  const click = async (expr) => {
    const at = await centerOf(expr);
    if (!at) return false;
    await mouse('mouseMoved', ...at); await mouse('mousePressed', ...at); await mouse('mouseReleased', ...at);
    await sleep(900);
    return true;
  };
  const openers = [
    ['toolbar row color', 'document.querySelector(\'.get-color-swatch\')'],
    ['quick add', 'document.querySelector(\'.quick-color-add-btn\')'],
    ['swatch picker', 'document.querySelector(\'.color-swatch-picker-dot\')'],
    // (Last: the title screen shows its strip once its sections are opened, as dragtest_open.cjs does.)
    ['strip row', 'document.querySelectorAll(\'.playfield-color-strip .row-swatch\')[5]'],
  ];
  // (The strip opens its menu only when no color is picked to paint with.)
  await evaluate('document.querySelectorAll(\'.playfield-color-strip\').forEach((s) => Object.defineProperty(s.__vue__, \'paintColor\', {get: () => null, configurable: true}))');
  const out = {};
  for (const [name, expr] of openers) {
    for (let i = 0; name === 'strip row' && i < 10 && !(await evaluate('!!document.querySelector(\'.playfield-color-strip\')')); i++) {
      await evaluate('[...document.querySelectorAll(\'.v-icon.mdi-chevron-down\')].forEach((i) => { const b = i.closest(\'button\'); if (b) b.click(); })');
      await sleep(1000);
      await evaluate('document.querySelectorAll(\'.playfield-color-strip\').forEach((s) => Object.defineProperty(s.__vue__, \'paintColor\', {get: () => null, configurable: true}))');
    }
    if (!(await click(expr))) {
      out[name] = 'missing'; continue;
    }
    const menu = '[...document.querySelectorAll(\'.menuable__content__active\')].pop()';
    if (!(await evaluate(`!!${menu}`))) {
      out[name] = 'no menu'; continue;
    }
    const hover = await evaluate(`(() => { const g = [...${menu}.querySelectorAll('div')].filter((d) => getComputedStyle(d).display === 'grid').pop();
      const c = g && g.children[2]; if (!c) return 'null'; const r = c.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`);
    if (hover !== 'null') {
      await mouse('mouseMoved', ...JSON.parse(hover)); await sleep(300);
    }
    out[name] = JSON.parse(await evaluate(`(() => {
      const m = ${menu};
      const props = (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect();
        return {rect: [r.x, r.y, r.width, r.height].map(Math.round).join(','), display: s.display, cols: s.gridTemplateColumns, padding: s.padding,
          margin: s.margin, shadow: s.boxShadow, cursor: s.cursor, bg: s.backgroundColor, title: e.getAttribute('title'), kids: e.children.length}; };
      const card = m.querySelector('.v-card');
      const grids = [...m.querySelectorAll('div')].filter((d) => getComputedStyle(d).display === 'grid');
      return JSON.stringify({card: props(card), grids: grids.map((g) => ({grid: props(g), cells: [0, 1, 2, ...[...g.children].map((c, i) => (c.matches('.selected') ? i : -1)).filter((i) => i >= 0)]
        .filter((i) => g.children[i]).map((i) => ({i, ...props(g.children[i]), selected: g.children[i].classList.contains('selected')}))}))});
    })()`));
    if (process.env.PICK && hover !== 'null') {
      // (PICK=1: clicks the hovered color too, and prints what the opener shows before and after: its color, or the count of quick colors.)
      const state = name === 'quick add' ? 'document.querySelectorAll(\'.quick-color-swatch\').length' :
        (name === 'strip row' ? `${expr}.closest('.playfield-color-strip').__vue__.value[5]` : `getComputedStyle(${expr}).backgroundColor`);
      const before = await evaluate(state);
      await mouse('mousePressed', ...JSON.parse(hover)); await mouse('mouseReleased', ...JSON.parse(hover)); await sleep(900);
      console.log(`${name} pick: ${before} -> ${await evaluate(state)}, menus open ${await evaluate('document.querySelectorAll(\'.menuable__content__active\').length')}`);
    }
    await send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await sleep(600);
    if (await evaluate('document.querySelectorAll(\'.menuable__content__active\').length')) {
      await mouse('mouseMoved', 2, 2); await mouse('mousePressed', 2, 2); await mouse('mouseReleased', 2, 2); await sleep(600);
    }
  }
  fs.writeFileSync(process.env.SNAP, JSON.stringify(out, null, 1));
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : v.grids.length + ' grid(s), ' + v.grids.map((g) => g.grid.kids).join('/')}`).join('\n'));
};
