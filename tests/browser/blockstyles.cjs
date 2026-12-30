// Steps for cdp2c.cjs: the colors every block and toolbox category is drawn in (asked 2026-12-29: "do block styles", the colors moved to
// the theme's block styles without a block looking different). On the Blocks tab (the first), every block type of Blockly.Blocks is made on the
// workspace and its three colors (colourPrimary, colourSecondary, colourTertiary) read; then each choice of each of its dropdowns is set
// in turn (the extensions that color a block by its dropdown) and the colors read again. And every toolbox category's color.
// Writes STYLES_OUT (a JSON file) for comparing two runs: node tests/browser/blockstyles-compare.cjs before.json after.json.
// PREFS=desat, dark or both: the Desaturate Blockly block colors and Dark Mode settings on. VCSGM_PATH (optional): a project loaded
// first (a PXE one has the most player choices).
// usage (from the repo root): STYLES_OUT=<abs .json> [PREFS=...] [VCSGM_PATH=<abs .vcsgm>] STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
const fs = require('fs');

module.exports = async ({send, evaluate, sleep, APP}) => {
  const prefs = process.env.PREFS || '';
  const settings = [
    ['vcs-game-maker.showStartupTips', 'false'],
    ...(/desat|both/.test(prefs) ? [['vcs-game-maker.desaturateBlocklyColors', 'true']] : []),
    ...(/dark|both/.test(prefs) ? [['vcs-game-maker.darkMode', 'true']] : []),
  ];
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); ` +
    settings.map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`).join(' ') + ' }'});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1200, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await send('Page.navigate', {url: APP + '#/'});
  await sleep(6000);
  const result = await evaluate(`(() => {
    // (Blockly's module from webpack's module cache, through a chunk whose runtime hands over the require.)
    const chunks = Object.keys(self).filter((key) => key.startsWith('webpackChunk')).map((key) => self[key]);
    if (!chunks.length) return JSON.stringify({error: 'no webpack chunk list'});
    let req = null;
    chunks[0].push([[Symbol('blockstyles')], {}, (r) => { req = r; }]);
    if (!req || !req.c) return JSON.stringify({error: 'no module cache'});
    const Blockly = Object.values(req.c).map((m) => m && m.exports).find((e) => e && e.Blocks && e.inject && e.Xml);
    if (!Blockly) return JSON.stringify({error: 'no Blockly module'});
    const ws = Blockly.getMainWorkspace();
    if (!ws || !ws.newBlock) return JSON.stringify({error: 'no workspace'});
    const colours = (block) => [block.style.colourPrimary, block.style.colourSecondary, block.style.colourTertiary].join(' ');
    const blocks = {};
    const errors = {};
    Blockly.Events.disable();
    try {
      Object.keys(Blockly.Blocks).sort().forEach((type) => {
        let block = null;
        try {
          block = ws.newBlock(type);
          block.initSvg();
          block.render();
          const entry = {base: colours(block)};
          block.inputList.forEach((input) => input.fieldRow.forEach((field) => {
            if (!field.name || typeof field.getOptions !== 'function') return;
            let options;
            try { options = field.getOptions(false); } catch (e) { return; }
            const was = field.getValue();
            options.forEach((option) => {
              const value = option[1];
              if (typeof value !== 'string') return;
              try { field.setValue(value); entry[field.name + '=' + value] = colours(block); } catch (e) { /* not settable */ }
            });
            try { field.setValue(was); } catch (e) { /* as it was */ }
          }));
          blocks[type] = entry;
        } catch (e) {
          errors[type] = String(e && e.message || e).slice(0, 120);
        } finally {
          try { if (block) block.dispose(false); } catch (e) { /* gone */ }
        }
      });
    } finally {
      Blockly.Events.enable();
    }
    const toolbox = ws.getToolbox();
    const categories = [];
    const walk = (items) => items.forEach((item) => {
      if (item.getName) categories.push([item.getName(), item.colour_ || '']);
      if (item.getChildToolboxItems) walk(item.getChildToolboxItems());
    });
    if (toolbox) walk(toolbox.getToolboxItems().filter((item) => !item.getParent || !item.getParent()));
    return JSON.stringify({blocks, errors, categories});
  })()`);
  const data = JSON.parse(result);
  if (data.error) { console.log('FAIL:', data.error); return; }
  fs.writeFileSync(process.env.STYLES_OUT, JSON.stringify(data, null, 1));
  console.log('blocks', Object.keys(data.blocks).length, 'not made', Object.keys(data.errors).length, 'categories', data.categories.length,
    'written', process.env.STYLES_OUT);
};
