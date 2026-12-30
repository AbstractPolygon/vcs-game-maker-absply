// Steps for cdp2c.cjs: the generated code (the Generated tab's: batari Basic, or 7800basic for a second console project) of every project
// listed in VCSGM_LIST (a text file, one absolute path a line), loaded one after another in the same page, written to OUTDIR/<name>.txt;
// a project whose code stops at an error gets the error's text there instead ("ERROR: ..."). For checking that a change to the generators
// leaves the code as it was: run it before and after, and compare the two folders (diff -r). Prints a line a project.
// usage (from the repo root): VCSGM_LIST=<abs .txt> OUTDIR=<abs dir> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
const fs = require('fs');
const path = require('path');

module.exports = async ({send, evaluate, sleep, APP}) => {
  const list = fs.readFileSync(process.env.VCSGM_LIST, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const outdir = process.env.OUTDIR;
  fs.mkdirSync(outdir, {recursive: true});
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  // (The generated code's module from webpack's module cache, through a chunk whose runtime hands over the require.)
  await evaluate(`(() => {
    const chunks = Object.keys(self).filter((key) => key.startsWith('webpackChunk')).map((key) => self[key]);
    let req = null;
    chunks[0].push([[Symbol('gendump')], {}, (r) => { req = r; }]);
    window.__gen = Object.values(req.c).map((m) => m && m.exports).find((e) => e && e.ensureGeneratedCode && e.markGeneratedStale);
    return !!window.__gen;
  })()`);
  for (const file of list) {
    const name = path.basename(file).replace(/\.vcsgm$/i, '');
    await evaluate("localStorage.setItem('vcs-game-maker.__gendump', '')");
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [file]});
    await sleep(2500);
    const text = await evaluate(`(() => {
      try {
        window.__gen.markGeneratedStale();
        window.__gen.ensureGeneratedCode();
        return window.__gen.useGeneratedBasic().value || '';
      } catch (e) {
        return 'ERROR: ' + (e && e.message ? e.message : String(e));
      }
    })()`);
    fs.writeFileSync(path.join(outdir, `${name}.txt`), String(text));
    console.log(`${name} ${/^ERROR: /.test(text) ? text.slice(0, 120) : String(text).length}`);
  }
};
