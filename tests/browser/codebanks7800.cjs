// Steps for cdp2c.cjs: program code in the other banks on the second console (asked 2026-12-28, src/utils/code-banks-7800.js). Needs
// tests/hooks/hook_7800.cjs on: its window.__vcs7800ForceOver takes the first build as over by that many bytes in bank 1, so the routines
// move although they fit. PROJECT (tests/projects/textbox_7800.vcsgm: text boxes, whose text the screen reads from the tables copied to
// every code bank) is built at SIZE (512k) as it is and forced FORCE (200) bytes over; the forced build must move routines to bank 2 and
// up and leave more room in bank 1, and its pictures (tests/js7800/framepng.cjs) at FRAMES (400, 800) with INPUT the same as the plain
// build's. OUTDIR keeps the two ROMs.
const fs = require('fs');
const path = require('path');
const {spawnSync} = require('child_process');
const P = require('../lib/paths.cjs');

module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  const project = process.env.PROJECT || P.REPO + 'tests/projects/textbox_7800.vcsgm';
  const size = process.env.SIZE || '512k';
  const force = Number(process.env.FORCE || 200);
  const frames = (process.env.FRAMES || '400,800').split(',').map(Number);
  const input = process.env.INPUT || '120:fire:down,126:fire:up,300:left:down,400:left:up,500:right:down,700:right:up';
  const out = process.env.OUTDIR || path.join(require('os').tmpdir(), 'codebanks7800');
  fs.mkdirSync(out, {recursive: true});
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false});
  const ready = async () => {
    for (let i = 0; i < 40; i++) {
      await sleep(1000);
      if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) return;
    }
  };
  await send('Page.navigate', {url: APP + '#/project'});
  await ready();
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [project]});
  await sleep(5000);
  await evaluate(`(() => { const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration')); c.romSize7800 = '${size}';
    localStorage.setItem('vcs-game-maker.configuration', JSON.stringify(c)); return 1; })()`);
  await send('Page.reload', {});
  await sleep(4000);
  await ready();
  const build = async (over, name) => {
    await evaluate(`(() => { window.__vcs7800ForceOver = ${over || 0}; window.__vcs7800 = null;
      document.querySelectorAll('.compile-log-info, .compile-log-error, .compile-log-warning, .compile-log-stage').forEach((e) => e.remove()); return 1; })()`);
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /update rom|rom up to date/i.test(x.textContent)); b.click(); return 1; })()`);
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      if (await evaluate('!!(window.__vcs7800 && window.__vcs7800.rom)') ||
          await evaluate(`[...document.querySelectorAll('.compile-log-error')].length > 0`)) break;
    }
    await sleep(1000);
    const log = await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error, .compile-log-warning, .compile-log-stage')]
      .map((e) => e.textContent.trim()).join('\\n')`);
    const rom = JSON.parse(await evaluate('JSON.stringify((window.__vcs7800 && window.__vcs7800.rom) || [])'));
    const file = path.join(out, `${name}.a78`);
    fs.writeFileSync(file, Buffer.from(rom));
    const room = /(-?\d+) bytes of ROM space left in the main area of bank 1\b/.exec(log);
    return {log, file, built: rom.length > 0, room: room ? Number(room[1]) : null};
  };
  const plain = await build(0, 'plain');
  ok('plain build', plain.built && !/moving routines/.test(plain.log), `bank 1 room ${plain.room}`);
  const moved = await build(force, 'moved');
  const banks = moved.log.split('\n').filter((line) => /^Bank \d+: /.test(line));
  ok('forced build moves routines', moved.built && /moving routines to the other banks/.test(moved.log) && banks.length > 0,
      banks.join(' | ') || moved.log.split('\n').slice(-3).join(' '));
  ok('more room in bank 1', moved.room !== null && plain.room !== null && moved.room > plain.room, `${plain.room} -> ${moved.room}`);
  const picture = (file, frame) => spawnSync('node', [P.REPO + 'tests/js7800/framepng.cjs', file, String(frame), path.join(out, 'frame.png')],
      {env: {...process.env, INPUT: input}, encoding: 'utf8'}).stdout;
  frames.forEach((frame) => {
    const a = picture(plain.file, frame);
    const b = picture(moved.file, frame);
    ok(`frame ${frame} the same`, a && a === b, a === b ? '' : `\n${a}\n---\n${b}`);
  });
};
