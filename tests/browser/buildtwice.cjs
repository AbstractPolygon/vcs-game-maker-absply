// Steps for cdp2c.cjs: loads VCSGM_PATH and builds it BUILDS times (default 3) in the same page, printing for each build whether it
// succeeded, how many attempts it took and the lines of its build log that match LOG_FILTER (default: the stage lines). A build after a
// good one starts from that one's bank layout, so this shows whether a build of the same file comes out the same each time. With FIRST_PATH
// the first build is of that file, and the ones after it of VCSGM_PATH (as when a project is changed between two builds).
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const load = async (path) => {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [path]});
    await sleep(4000);
  };
  await load(process.env.FIRST_PATH || process.env.VCSGM_PATH);
  const filter = new RegExp(process.env.LOG_FILTER || 'attempt|succeeded|failed|trying|planned|gave up|did not fit', 'i');
  const builds = parseInt(process.env.BUILDS || '3', 10);
  for (let b = 1; b <= builds; b++) {
    if (b === 2 && process.env.FIRST_PATH) await load(process.env.VCSGM_PATH);
    const clicked = await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom|rom up to date/i.test(b.textContent)); if (!btn) return 0; btn.disabled = false; btn.click(); return 1; })()`);
    if (!clicked) { console.log(`build ${b}: no build button`); break; }
    await sleep(1500);
    let log = '';
    for (let i = 0; i < 600; i++) {
      await sleep(500);
      log = await evaluate("[...document.querySelectorAll('.compile-log-line')].map((e) => e.innerText).join('\\n')");
      if (/Build succeeded|gave up|Build failed|do not fit/i.test(log || '')) break;
    }
    const lines = String(log || '').split('\n');
    const attempts = lines.filter((line) => /generating bBasic code/i.test(line)).length;
    console.log(`build ${b}: ${/Build succeeded/i.test(log) ? 'SUCCEEDED' : 'FAILED'}, ${attempts} attempts`);
    console.log(lines.filter((line) => filter.test(line)).slice(0, 60).map((line) => '  ' + line).join('\n'));
    await sleep(2000);
  }
};
