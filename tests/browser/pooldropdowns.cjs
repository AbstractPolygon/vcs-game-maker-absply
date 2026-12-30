// Steps for cdp2c.cjs: the choices every dropdown offers, for the Sprite pool's choices ("pool sprite", "all pool sprites", "any pool
// sprite"), which a block shows only where they mean something (blocks/sprite-pool.js). Loads VCSGM_PATH (a project with more than two
// players and pool blocks, e.g. tests/projects/poolinline_dpc_small.vcsgm), then on the Blocks tab:
// - every dropdown of every block of the project: its choices and value, and whether the block has the pool range input (POOLID);
// - every block type made new on the workspace (outside a pool block): each dropdown's choices;
// - every dropdown whose choices can hold a pool choice (the options with the filter left out): whether it is the pool dropdown class
//   (field_pool_dropdown); "missing" lists those that are not.
// Writes POOL_OUT (JSON) for comparing two runs (before and after a change): node -e with JSON.parse, or diff of the files.
// usage (from the repo root): POOL_OUT=<abs .json> VCSGM_PATH=<abs .vcsgm> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
const fs = require('fs');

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
  const result = await evaluate(`(() => {
    const chunks = Object.keys(self).filter((key) => key.startsWith('webpackChunk')).map((key) => self[key]);
    let req = null;
    chunks[0].push([[Symbol('pooldropdowns')], {}, (r) => { req = r; }]);
    const Blockly = Object.values(req.c).map((m) => m && m.exports).find((e) => e && e.Blocks && e.inject && e.Xml);
    const ws = Blockly.getMainWorkspace();
    const poolClass = Blockly.registry.getClass(Blockly.registry.Type.FIELD, 'field_pool_dropdown');
    const isPool = (value) => typeof value === 'string' && /^(player)?pool(all|any)?$/.test(value);
    const dropdowns = (block) => block.inputList.flatMap((input) => input.fieldRow).filter((field) => field.name && field instanceof Blockly.FieldDropdown);
    const choices = (field) => { try { return field.getOptions(false).map((option) => option[1]).join(','); } catch (e) { return 'ERR ' + e.message; } };
    // (The choices without the pool filter: the getOptions of FieldDropdown itself.)
    const rawChoices = (field) => { try { return Blockly.FieldDropdown.prototype.getOptions.call(field, false).map((option) => option[1]); } catch (e) { return []; } };
    const project = ws.getAllBlocks(true).map((block) => ({
      type: block.type,
      fields: dropdowns(block).map((field) => field.name + '=' + field.getValue() + ' [' + choices(field) + ']').join(' | '),
      poolid: !!block.getInput('POOLID'),
    })).map((entry) => entry.type + ' ' + entry.fields + (entry.poolid ? ' POOLID' : ''));
    const fresh = {};
    const missing = [];
    Blockly.Events.disable();
    try {
      Object.keys(Blockly.Blocks).sort().forEach((type) => {
        let block = null;
        try {
          block = ws.newBlock(type);
          block.initSvg();
          block.render();
          fresh[type] = dropdowns(block).map((field) => field.name + ' [' + choices(field) + ']').join(' | ');
          dropdowns(block).forEach((field) => {
            if (rawChoices(field).some(isPool) && !(poolClass && field instanceof poolClass)) missing.push(type + '.' + field.name);
          });
        } catch (e) {
          fresh[type] = 'ERR ' + e.message;
        } finally {
          if (block) block.dispose(false);
        }
      });
    } finally {
      Blockly.Events.enable();
    }
    return JSON.stringify({project, fresh, missing, poolClass: !!poolClass});
  })()`);
  fs.writeFileSync(process.env.POOL_OUT, result);
  const parsed = JSON.parse(result);
  console.log(`project blocks ${parsed.project.length}, types ${Object.keys(parsed.fresh).length}, pool class ${parsed.poolClass}, missing ${parsed.missing.length}: ${parsed.missing.join(' ')}`);
};
