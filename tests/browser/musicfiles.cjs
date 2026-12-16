// Steps for cdp2c.cjs: the Music tab's .vcsmus files (utils/music-files.js). Loads VCSGM_PATH, exports the first song, its first pattern and
// the song bank into DLDIR (default C:/tmp/vcsmus-dl), then reads each back: the song into a new song, the pattern into a new pattern of
// it, the bank over the project. (Only .vcsmus files count: the test browser can save other downloads there, as a
// component update.) Prints the file names and whether what was read matches what was saved (the patterns' notes and
// instruments, the sequence), and the songs after the bank.
const fs = require('fs');
const path = require('path');
module.exports = async ({send, evaluate, sleep, APP}) => {
  const DLDIR = process.env.DLDIR || 'C:/tmp/vcsmus-dl';
  fs.rmSync(DLDIR, {recursive: true, force: true});
  fs.mkdirSync(DLDIR, {recursive: true});
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(5000);
  await evaluate('location.hash = \'#/music\'');
  await sleep(4000);
  await send('Browser.setDownloadBehavior', {behavior: 'allow', downloadPath: path.resolve(DLDIR)});
  const VM = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__);
    return out.find((v) => typeof v.handleUndoPattern === 'function'); })()`;
  // (A file dialog's input is kept instead of opened, for setFileInputFiles.)
  await evaluate(`(() => { const click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function() {
    if (this.type === 'file' && !this.isConnected) { window.__dialogInput = this; return; } return click.call(this); }; return 1; })()`);
  const files = () => fs.readdirSync(DLDIR).filter((f) => f.endsWith('.vcsmus'));
  const exportOne = async (call) => {
    const before = files();
    await evaluate(`(() => { const vm = ${VM}; ${call}; return 1; })()`);
    for (let i = 0; i < 20; i++) {
      await sleep(300); const added = files().filter((f) => !before.includes(f)); if (added.length) return added[0];
    }
    return null;
  };
  const songFile = await exportOne('vm.handleExportSong(vm.state.songs[0])');
  const patternFile = await exportOne('vm.handleExportPattern(vm.state.songs[0].patterns[0])');
  const bankFile = await exportOne('vm.handleExportSongBank()');
  console.log('files', songFile, patternFile, bankFile);
  const saved = JSON.parse(fs.readFileSync(path.join(DLDIR, songFile), 'utf8'));
  console.log('song file keys', Object.keys(saved).join(','), 'instruments', saved.soundEffects.length);
  const importFile = async (call, file) => {
    await evaluate('window.__dialogInput = null');
    await evaluate(`(() => { const vm = ${VM}; ${call}; return 1; })()`);
    await sleep(300);
    const obj = await send('Runtime.evaluate', {expression: 'window.__dialogInput'});
    await send('DOM.setFileInputFiles', {objectId: obj.result.result.objectId, files: [path.resolve(DLDIR, file)]});
    await evaluate('window.__dialogInput.dispatchEvent(new Event(\'change\'))');
    await sleep(1500);
  };
  const SHAPE = `(p) => JSON.stringify((p.tracks || []).map((t) => [t.channel, t.soundEffectId, (t.notes || []).length, JSON.stringify(t.notes)]))`;
  await evaluate(`(() => { const vm = ${VM}; vm.handleAddSong(); return 1; })()`);
  await sleep(1000);
  await importFile('vm.handleImportSong(vm.state.songs[vm.state.songs.length - 1])', songFile);
  console.log('song read back', await evaluate(`(() => { const vm = ${VM}; const shape = ${SHAPE}; const a = vm.state.songs[0]; const b = vm.state.songs[vm.state.songs.length - 1];
    return 'songs ' + vm.state.songs.length + ', name ' + b.name + ', patterns ' + (a.patterns.map(shape).join() === b.patterns.map(shape).join() ? 'same' : 'DIFFERENT') +
      ', sequence ' + (JSON.stringify(a.sequence) === JSON.stringify(b.sequence) ? 'same' : 'DIFFERENT') + ', id kept ' + (b.id === vm.state.songs.length); })()`));
  await evaluate(`(() => { const vm = ${VM}; const b = vm.state.songs[vm.state.songs.length - 1]; vm.handleAddPattern(b); return 1; })()`);
  await sleep(800);
  await importFile('(() => { const b = vm.state.songs[vm.state.songs.length - 1]; vm.handleImportPattern(b, b.patterns[b.patterns.length - 1]); })()', patternFile);
  console.log('pattern read back', await evaluate(`(() => { const vm = ${VM}; const shape = ${SHAPE}; const a = vm.state.songs[0].patterns[0]; const b = vm.state.songs[vm.state.songs.length - 1];
    const p = b.patterns[b.patterns.length - 1]; return 'patterns ' + b.patterns.length + ', id ' + p.id + ', name ' + p.name + ', ' + (shape(a) === shape(p) ? 'same' : 'DIFFERENT'); })()`));
  await importFile('vm.handleImportSongBank()', bankFile);
  console.log('bank read back', await evaluate(`(() => { const vm = ${VM}; return vm.state.songs.map((s) => s.id + ':' + s.name + ':' + s.patterns.length).join(' '); })()`));
};
