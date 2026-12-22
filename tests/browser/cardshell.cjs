// Steps for cdp2c.cjs: the card shell of each card tab (components/EntryCard.vue, UI cleanup item 9). On each tab of TABS (default every
// card tab), with a second card added when there is one: a real click on the first card's fold button and back (its title before, between
// and after), a real click on the card's padding (is it selected), Shift+mousedown on the card (is it prevented: Sound and Voice only), and a
// drag of the second card's strip onto the first (DragEvents with a DataTransfer: the strip's dragstart, the card's dragover and drop)
// with the classes the two cards get while it is dragged (the dragged one's, the drop mark) and the cards' IDs before and after.
// usage (from tests/browser): [VCSGM_PATH=...] [TABS=player,...] STEPS=./cardshell.cjs node cdp2c.cjs
const ALL = 'titlescreen,player,pictures,background,scene,soundfx,vox,text,data';
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false});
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
  const click = async (x, y, extra = {}) => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1, ...extra});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0, ...extra});
    await sleep(700);
  };
  // (The cards: the elements holding a drag strip in the tab's card list.)
  const CARDS = '[...document.querySelectorAll(\'.v-main .entry-list-item .card-drag-handle\')].map((h) => h.parentElement)';
  const ids = () => evaluate(`${CARDS}.map((c) => ((c.querySelector('.card-id-badge') || {}).textContent || '').trim().split(/\\s/)[0]).join(' ')`);
  for (const tab of (process.env.TABS || ALL).split(',')) {
    await evaluate(`location.hash = '#/${tab}'`);
    await sleep(4000);
    const line = [tab];
    if (await evaluate(`${CARDS}.length`) < 2) {
      await evaluate('(() => { const b = [...document.querySelectorAll(\'.v-main .v-btn--fab\')].filter((x) => /^Add/.test(x.title)).pop(); if (b) b.click(); })()');
      await sleep(1500);
    }
    const n = await evaluate(`${CARDS}.length`);
    line.push(`cards ${n}`);
    if (!n) {
      console.log(line.join(' | ')); continue;
    }
    const fold = '(' + CARDS + ')[0].querySelector(\':scope > .card-collapse-btn\')';
    const foldAt = async () => JSON.parse(await evaluate(`(() => { const b = ${fold}; b.scrollIntoView({block: 'center'}); const r = b.getBoundingClientRect();
      return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
    const titles = [await evaluate(`${fold}.title`)];
    await click(...await foldAt()); titles.push(await evaluate(`${fold}.title`));
    await click(...await foldAt()); titles.push(await evaluate(`${fold}.title`));
    line.push('fold ' + titles.join(' > '));
    const pad = JSON.parse(await evaluate(`(() => { const c = (${CARDS})[0]; c.scrollIntoView({block: 'center'}); const r = c.getBoundingClientRect();
      return JSON.stringify([r.x + 6, r.bottom - 5]); })()`));
    await click(...pad);
    line.push('selected ' + await evaluate(`[...(${CARDS})[0].classList].some((c) => /-selected$/.test(c))`));
    line.push('shift prevented ' + await evaluate(`(() => { const e = new MouseEvent('mousedown', {bubbles: true, cancelable: true, shiftKey: true});
      (${CARDS})[0].dispatchEvent(e); return e.defaultPrevented; })()`));
    if (n >= 2) {
      const before = await ids();
      const marks = (k) => evaluate(`[...(${CARDS})[${k}].classList].filter((c) => /drag-reorder/.test(c)).join('.') || '-'`);
      await evaluate(`(() => { window.__dt = new DataTransfer(); (${CARDS})[1].querySelector(':scope > .card-drag-handle')
        .dispatchEvent(new DragEvent('dragstart', {bubbles: true, cancelable: true, dataTransfer: window.__dt})); })()`);
      await sleep(300);
      const dragging = await marks(1);
      await evaluate(`(() => { const c = (${CARDS})[0]; const r = c.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.x + 20, clientY: r.y + 10};
        c.dispatchEvent(new DragEvent('dragenter', at)); c.dispatchEvent(new DragEvent('dragover', at)); })()`);
      await sleep(300);
      const over = await marks(0);
      await evaluate(`(() => { const cards = ${CARDS}; const r = cards[0].getBoundingClientRect();
        cards[0].dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.x + 20, clientY: r.y + 10}));
        cards[1].querySelector(':scope > .card-drag-handle').dispatchEvent(new DragEvent('dragend', {bubbles: true, dataTransfer: window.__dt})); })()`);
      await sleep(1200);
      line.push(`drag: dragged ${dragging}, target ${over}, ${before} > ${await ids()}`);
    }
    console.log(line.join(' | '));
  }
};
