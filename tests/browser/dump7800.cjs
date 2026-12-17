// Steps for cdp2c.cjs: makes the 7800basic program of every 7800 project listed in VCSGM_LIST (a text file, one absolute path a line) and
// saves it with the PNGs it reads as OUTDIR/<file name without .vcsgm>/game.bas (and the PNGs), for tests/js7800/romsizes.cjs, which builds
// them again at each ROM size. Needs tests/hooks/hook_7800.cjs on (node tests/hooks/unhook.cjs takes it out again).
const fs = require('fs');
const path = require('path');
module.exports = async ({send, evaluate, sleep, APP}) => {
  const list = fs.readFileSync(process.env.VCSGM_LIST, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  for (const file of list) {
    const name = path.basename(file).replace(/\.vcsgm$/i, '');
    await send('Page.navigate', {url: APP + '#/project'});
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
    }
    await sleep(1500);
    await evaluate('window.__vcs7800src = null; window.__vcs7800files = null');
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [file]});
    await sleep(4000);
    await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if (await evaluate('!!window.__vcs7800files')) break;
    }
    const source = await evaluate('window.__vcs7800src');
    const files = await evaluate(`JSON.stringify(Object.fromEntries(Object.entries(window.__vcs7800files || {}).map(([k, v]) => [k, Array.from(v)])))`);
    if (!source) {
      console.log(name, 'NO PROGRAM');
      continue;
    }
    const dir = path.join(process.env.OUTDIR, name);
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, 'game.bas'), source);
    Object.entries(JSON.parse(files || '{}')).forEach(([fileName, bytes]) => {
      fs.mkdirSync(path.dirname(path.join(dir, fileName)), {recursive: true});
      fs.writeFileSync(path.join(dir, fileName), Buffer.from(bytes));
    });
    console.log(name, 'saved', Object.keys(JSON.parse(files || '{}')).length, 'files');
  }
};
