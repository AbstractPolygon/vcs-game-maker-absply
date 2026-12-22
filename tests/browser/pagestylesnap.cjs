// Steps for cdp2c.cjs (pagestylesnap): every element's computed style on every tab (UI cleanup phase 4: a style block moved to a file must
// change nothing). For each tab of TABS (default every tab): each element of the page in order, as its tag and classes, its place, and
// a hash of every computed style property (with the first property that differs findable by FULL=1, which writes them all). Written as
// JSON to SNAP; compare two with pagestylediff.cjs. DARK=1, SOFT=1: Dark Mode, Soft Colors.
// usage (from tests/browser): [VCSGM_PATH=...] SNAP=C:/tmp/before.json [TABS=player,...] [DARK=1] [SOFT=1] STEPS=./pagestylesnap.cjs
//   node cdp2c.cjs
const fs = require('fs');
const ALL = 'about,titlescreen,player,pictures,background,scene,soundfx,music,scorefont,vox,text,data,configuration,generated,project,';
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
  if (process.env.DARK) await evaluate('document.querySelector(\'.v-application\').classList.add(\'dark-mode\')');
  if (process.env.SOFT) await evaluate('document.querySelector(\'.v-application\').classList.add(\'desaturate-app-colors\')');
  const out = {};
  for (const tab of (process.env.TABS || ALL).split(',')) {
    await evaluate(`location.hash = '#/${tab}'`);
    await sleep(4500);
    out[tab || 'blocks'] = await evaluate(`(() => {
      const hash = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; };
      return [...document.querySelectorAll('body *')].filter((el) => !el.closest('svg, .blocklyWidgetDiv, canvas')).slice(0, 6000).map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const props = [...cs].filter((p) => !/^(transition|animation)/.test(p)).map((p) => p + ':' + cs.getPropertyValue(p));
        const before = getComputedStyle(el, '::before'); const after = getComputedStyle(el, '::after');
        const pseudo = [before, after].map((x) => [x.content, x.backgroundColor, x.width, x.height, x.top, x.left, x.opacity, x.borderTopColor].join('|')).join('/');
        return [el.tagName.toLowerCase() + '.' + [...el.classList].sort().join('.'), [r.x, r.y, r.width, r.height].map(Math.round).join(','),
          hash(props.join(';') + pseudo)${process.env.FULL ? ', props.join(\';\') + pseudo' : ''}];
      });
    })()`);
    console.log(tab || 'blocks', out[tab || 'blocks'].length);
  }
  fs.writeFileSync(process.env.SNAP, JSON.stringify(out));
};
