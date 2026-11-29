// Steps for cdp2c.cjs: builds every project listed in VCSGM_LIST (a text file, one absolute path a line) in one browser, each after a fresh load of
// the page, and saves each ROM as OUTDIR/<file name without .vcsgm>.bin. Prints one line a project: OK or FAIL (with the first error line of the
// build log) and the ROM's size. For build sweeps: run it on a branch and on the commit before, then compare the ROMs (audiotrace.cjs and the like).
const fs = require('fs');
const path = require('path');
module.exports = async ({send, evaluate, sleep, APP}) => {
  const list = fs.readFileSync(process.env.VCSGM_LIST, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const outdir = process.env.OUTDIR;
  fs.mkdirSync(outdir, {recursive: true});
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  for (const file of list) {
    const name = path.basename(file).replace(/\.vcsgm$/i, '');
    await send('Page.navigate', {url: APP + '#/project'});
    for (let i = 0; i < 60; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
    await sleep(1500);
    await evaluate("sessionStorage.removeItem('vcsgm-last-loaded-rom')");
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [file]});
    await sleep(4000);
    await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
    let text = '';
    for (let i = 0; i < 600; i++) { await sleep(500); text = await evaluate('document.body.innerText'); if (/Build succeeded|Build failed/i.test(text)) break; }
    await sleep(1500);
    const base64 = await evaluate("sessionStorage.getItem('vcsgm-last-loaded-rom')");
    const ok = /Build succeeded/i.test(text) && base64;
    if (base64) fs.writeFileSync(path.join(outdir, `${name}.bin`), Buffer.from(base64, 'base64'));
    const log = ok ? '' : await evaluate("[...document.querySelectorAll('.compile-log-line')].map((e) => e.innerText).filter((t) => /error|fail/i.test(t)).slice(0, 1).join(' ')");
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${base64 ? Buffer.from(base64, 'base64').length : 0} ${log || ''}`.trim());
  }
};
