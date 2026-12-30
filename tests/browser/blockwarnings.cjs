// Steps for cdp2c.cjs: the warning icons the Blocks tab puts on blocks the build stops at (hooks/block-warnings.js, showBlockWarnings in
// components/BlocklyComponent.vue). Loads VCSGM_PATH (a second console project with a "for each" Sprite pool block and a variable, e.g.
// tests/projects/pool_7800.vcsgm), then on the Blocks tab:
// - a: "Set <variable> to square root of <variable>" put first in the "for each" pool block (the second console has no square root of a
//   variable; the build makes a copy of it for each pool sprite): the code is made, and the error's warning is on the square root block;
// - b: the block's choice changed to "absolute": its warning goes; the code is made again (the second console has no absolute value
//   of a variable in this block either: the warning comes back with that text);
// - c: a block the second console does not have, put on the canvas: its warning shows with no build;
// - d: that block disabled: its warning goes.
// Also the classes of the toolbox's categories. Prints a line a step.
// usage (from the repo root): VCSGM_PATH=<abs .vcsgm> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1200, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/'});
  await sleep(6000);
  await evaluate(`(() => {
    const chunks = Object.keys(self).filter((key) => key.startsWith('webpackChunk')).map((key) => self[key]);
    let req = null;
    chunks[0].push([[Symbol('blockwarnings')], {}, (r) => { req = r; }]);
    const all = Object.values(req.c).map((m) => m && m.exports);
    window.__B = all.find((e) => e && e.Blocks && e.inject && e.Xml);
    window.__gen = all.find((e) => e && e.ensureGeneratedCode && e.markGeneratedStale);
    window.__b78 = all.find((e) => e && e.supports7800);
    window.__warn = (block) => { const icon = block.getIcon(window.__B.icons.IconType.WARNING); return icon ? icon.getText() : null; };
    window.__build = () => { try { window.__gen.markGeneratedStale(); window.__gen.ensureGeneratedCode(); return 'built'; } catch (e) { return 'ERROR: ' + e.message; } };
    window.__warned = () => window.__B.getMainWorkspace().getAllBlocks(false).filter((b) => window.__warn(b)).map((b) => b.type + ': ' + window.__warn(b));
  })()`);
  const step = async (name, code, wait = 800) => {
    await evaluate(code);
    await sleep(wait);
    console.log(name, JSON.stringify(await evaluate('window.__stepResult || null')));
  };
  await step('toolbox', `window.__stepResult = (() => {
    const toolbox = __B.getMainWorkspace().getToolbox();
    const names = new Set(toolbox.getToolboxItems().map((item) => item.constructor.name));
    return [...names];
  })()`);
  await step('warned at load', 'window.__stepResult = __warned()');
  await step('a', `window.__stepResult = (() => {
    const ws = __B.getMainWorkspace();
    const each = ws.getBlocksByType('sprite_pool_each', false)[0];
    const variable = ws.getAllVariables()[0];
    const set = __B.serialization.blocks.append({type: 'variables_set', fields: {VAR: {id: variable.getId()}}, inputs: {VALUE: {block: {type: 'math_single',
      fields: {OP: 'ROOT'}, inputs: {NUM: {block: {type: 'variables_get', fields: {VAR: {id: variable.getId()}}}}}}}}}, ws);
    const input = each.getInput('DO');
    const first = input.connection.targetBlock();
    if (first) { input.connection.disconnect(); set.nextConnection.connect(first.previousConnection); }
    input.connection.connect(set.previousConnection);
    window.__root = set.getInputTargetBlock('VALUE');
    return 'put in ' + each.type;
  })()`, 1500);
  await step('a build', `window.__stepResult = __build()`);
  await step('a warned', `window.__stepResult = __warned()`, 500);
  await step('b', `window.__stepResult = (__root.setFieldValue('ABS', 'OP'), 'changed')`, 1500);
  await step('b warned', `window.__stepResult = __warned()`, 500);
  await step('b build', `window.__stepResult = __build()`);
  await step('c', `window.__stepResult = (() => {
    const ws = __B.getMainWorkspace();
    const type = Object.keys(__B.Blocks).find((t) => !__b78.supports7800(t) && /^sprite_|^background_/.test(t) && !/pool/.test(t));
    window.__missing = __B.serialization.blocks.append({type}, ws);
    window.__missing.moveBy(600, 600);
    return type;
  })()`, 1500);
  await step('c warned', `window.__stepResult = __warned()`, 500);
  await step('d', `window.__stepResult = (__missing.setEnabled(false), 'disabled')`, 1500);
  await step('d warned', `window.__stepResult = __warned()`, 500);
};
