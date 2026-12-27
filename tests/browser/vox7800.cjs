// The AtariVox of the second console in the app's emulator (asked 2026-12-26: the AtariVox on test7800). Loads VCSGM_PATH
// (tests/projects/vox_7800.vcsgm: the AtariVox option on; ck 1 once its memory has answered, ld 42 the byte read back), builds it, and
// checks: the page plugged an AtariVox into the worker (setAtariVox true); its memory answers the game (ck 1, ld 42, read from the
// worker's RAM with its peek call); the speech chip got 7800basic's start (31) and the phrase HE EH LE OWWW (183 131 145 164) (the
// worker's atariVoxSent call); and its speech reached the page (auxaudio messages, some of them not silent). SYM is the build's symbol
// file (tests/browser/build7800.cjs writes it). BACKEND7800=test7800 runs it on the second 7800 emulator. Prints PASS or FAIL lines.
module.exports = async ({send, evaluate, sleep, APP, fs}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  const symbols = {};
  fs.readFileSync(process.env.SYM, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^(\S+)\s+([0-9a-f]{4})/i.exec(line);
    if (m) symbols[m[1]] = parseInt(m[2], 16);
  });
  const addresses = ['ck', 'ld'].map((name) => symbols[name]);
  const settings = process.env.BACKEND7800 ? {backend7800: process.env.BACKEND7800} : {};
  // (Every worker the page starts records what it is told about the AtariVox, the answers to peek and the speech it sends.)
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.emulatorSettings', JSON.stringify(${JSON.stringify(settings)})); }
    window.__vox = []; window.__peek = {}; window.__workers = []; window.__speech = {messages: 0, loud: 0};
    const BaseWorker = window.Worker;
    window.Worker = class extends BaseWorker {
      constructor(...args) {
        super(...args);
        window.__workers.push(this);
        this.addEventListener('message', (event) => {
          const m = event.data || {};
          if (m.type === 'peek') window.__peek[m.id] = m.values;
          if (m.type === 'auxaudio') {
            window.__speech.messages++;
            if (new Float32Array(m.samples).some((v) => Math.abs(v) > 0.01)) window.__speech.loud++;
          }
        });
      }
      postMessage(message, transfer) {
        if (message && message.type === 'call' && message.name === 'setAtariVox') window.__vox.push(message.args[0]);
        return super.postMessage(message, transfer);
      }
    };`});
  await send('Page.navigate', {url: APP + '#/project'});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`(() => { const b = ${buttonWith('/update rom/i')}; if (b) b.click(); return 1; })()`);
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    if (await evaluate(`/Built a|failed/i.test(document.body.innerText)`)) break;
  }
  // (The phrase and the memory's jobs take a few seconds of play.)
  await sleep(6000);
  const vox = await evaluate('JSON.stringify(window.__vox)');
  ok('AtariVox plugged in', /true\]$/.test(vox), vox);
  const ask = async (name, args, id) => {
    await evaluate(`(() => { window.__workers[window.__workers.length - 1].postMessage({type: 'call', name: '${name}', args: ${JSON.stringify([...args, id])}}); return 1; })()`);
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      const v = await evaluate(`JSON.stringify(window.__peek[${JSON.stringify(id)}] || null)`);
      if (v !== 'null') return JSON.parse(v);
    }
    return null;
  };
  const ram = await ask('peek', [addresses], 'ram');
  ok('memory answers', ram && ram[0] === 1 && ram[1] === 42, JSON.stringify(ram));
  const sent = await ask('atariVoxSent', [], 'sent');
  ok('chip got the phrase', sent && sent.join(' ').startsWith('31 183 131 145 164'), JSON.stringify(sent && sent.slice(0, 8)));
  const speech = await evaluate('JSON.stringify(window.__speech)');
  ok('speech heard', JSON.parse(speech).loud > 10, speech);
};
