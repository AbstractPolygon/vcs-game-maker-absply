// Steps for cdp2c.cjs (with tests/hooks/hook_asm.cjs, hook_bb.cjs and hook_symtext.cjs on): loads VCSGM_PATH, builds it, waits for the game build's
// result (the ROM up to date button, or BUILD FAILED in the log, and no new log line for 10 seconds), then writes the last assembly, bB text and symbols the page
// kept to ASMOUT (.asm.txt, .bb.txt, .sym.txt beside it) and prints the result. For a build that fails at the bank planner: the assembly of its
// last attempt.
const fs = require('fs');
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  // (A big project takes a while to load: the Update ROM button shows once it has, and the build starts from it.)
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    if (await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return !!btn; })()`)) break;
  }
  await sleep(3000);
  // Done when the ROM is up to date or the log has BUILD FAILED, and no new log line for 10 seconds.
  let last = '';
  let count = -1;
  let still = 0;
  for (let i = 0; i < 2400; i++) {
    await sleep(500);
    const lines = await evaluate("[...document.querySelectorAll('.compile-log-line')].map((e) => e.innerText)") || [];
    last = lines[lines.length - 1] || '';
    still = lines.length === count ? still + 1 : 0;
    count = lines.length;
    const upToDate = await evaluate("[...document.querySelectorAll('button')].some((b) => /rom up to date/i.test(b.textContent))");
    if (still >= 20 && (upToDate || lines.some((l) => /^(BUILD FAILED|Build failed)/i.test(String(l).trim())))) break;
  }
  await sleep(1000);
  const out = process.env.ASMOUT;
  fs.writeFileSync(out + '.asm.txt', await evaluate("window.__vcsAsm || ''"));
  fs.writeFileSync(out + '.bb.txt', await evaluate("window.__vcsBbAtAsm || window.__vcsBb || ''"));
  fs.writeFileSync(out + '.sym.txt', await evaluate("window.__vcsSymText || ''"));
  fs.writeFileSync(out + '.log.txt', await evaluate("[...document.querySelectorAll('.compile-log-line')].map((e) => e.innerText).join(String.fromCharCode(10))"));
  // (The ROM the page loaded last, for a build that succeeded: ASMOUT.bin.)
  const base64 = await evaluate("sessionStorage.getItem('vcsgm-last-loaded-rom')");
  if (base64) fs.writeFileSync(out + '.bin', Buffer.from(base64, 'base64'));
  console.log('last line:', last);
};
