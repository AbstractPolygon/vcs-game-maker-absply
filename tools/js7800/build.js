'use strict';

// Bundles the JS7800 emulator core and tools/js7800/worker-entry.js into public/js7800 (committed,
// like the 6502.ts worker, so a normal build needs no extra step). The JS7800 source is not part
// of this repository: clone https://github.com/raz0red/js7800 at the commit in
// public/js7800/SOURCE.txt and pass its folder:
//
//   npm run build:js7800 -- ../js7800
//
// Only the emulator core (src/js/prosystem and the event bus) goes in. Three modules that need a
// page or a generated file are replaced by tools/js7800/stubs (the mouse for the light gun, the
// AudioContext, and the database of released games). The license texts are copied next to the
// worker, which is GPL v2 like JS7800.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..', '..');
const source = path.resolve(process.argv[2] || process.env.JS7800_SRC || path.join(root, '..', 'js7800'));
const sourceJs = path.join(source, 'src', 'js');
if (!fs.existsSync(path.join(sourceJs, 'prosystem', 'ProSystem.js'))) {
  console.error('JS7800 source not found at ' + source + ' (pass the folder of a js7800 checkout)');
  process.exit(1);
}
const outDir = path.join(root, 'public', 'js7800');

const STUBS = [
  {match: /[\\/]web[\\/]mouse\.js$/, file: 'mouse.js'},
  {match: /[\\/]web[\\/]audio\.js$/, file: 'audio.js'},
  {match: /[\\/]prosystem[\\/]ProSystemDat\.js$/, file: 'ProSystemDat.js'},
];

// Small changes to the core, made as it is bundled (each must find its text, or the build stops): the AtariVox of worker-entry.js sees the
// program's writes to SWCHA and CTLSWA with the CPU cycle they come at, and changes what a read of SWCHA shows (the speech chip's READY line
// and the memory's data line, and the lines of a driving controller, trak-ball or mouse) and sees the writes to the RIOT's timer (where
// 7800basic's controller reads start); the paddles of worker-entry.js see the program's
// writes to VBLANK (its bit 7 dumps the paddles' capacitors) with their cycle, and give bit 7 of INPT0 to INPT3 (a capacitor charged) and
// of INPT0 to INPT5 for a keypad (its columns) as they are read; the TIA's sound registers can be read (for the tests' tiaSound call); a KIL opcode jams the CPU (see the Sally.js entry).
const PATCHES = [
  {file: /[\\/]prosystem[\\/]Tia\.js$/, edits: [
    ['export {', 'function GetSoundRegisters() {\n  return [...tia_audc, ...tia_audf, ...tia_audv];\n}\n\nexport {\n  GetSoundRegisters,'],
  ]},
  {file: /[\\/]prosystem[\\/]Riot\.js$/, edits: [
    ['export {', 'function GetCycles() {\n  return riot_cycles;\n}\n\nexport {\n  GetCycles,'],
  ]},
  {file: /[\\/]prosystem[\\/]Memory\.js$/, edits: [
    ['function memory_FoldMirror(address) {', 'var memory_port_hook = null;\nfunction SetPortHook(hook) {\n  memory_port_hook = hook;\n}\n\n' +
      'function memory_FoldMirror(address) {'],
    ['  var data = memory_ReadBus(address);\n', '  var data = memory_ReadBus(address);\n' +
      '  if (address == SWCHA && memory_port_hook) {\n    memory_SyncRiot();\n    data = memory_port_hook.read(data) & 0xFF;\n  }\n'],
    ['  } else if (address >= TIM1T && address <= (T1024T | 0x8)) {\n    memory_SyncRiot();\n  }\n',
      '  } else if (address >= TIM1T && address <= (T1024T | 0x8)) {\n    memory_SyncRiot();\n' +
      '    if (memory_port_hook && memory_port_hook.timer) memory_port_hook.timer(address, Riot.GetCycles());\n' +
      '  } else if ((address == SWCHA || address == SWCHA + 1) && ' +
      'memory_port_hook) {\n    memory_SyncRiot();\n    memory_port_hook.write(address - SWCHA, data & 0xFF, Riot.GetCycles());\n  }\n'],
    ['function memory_SyncRiot() {', 'var memory_pot_hook = null;\nfunction SetPotHook(hook) {\n  memory_pot_hook = hook;\n}\n\n' +
      'function memory_SyncRiot() {'],
    ['    var reg = address & 0x0F;\n', '    var reg = address & 0x0F;\n    if (memory_pot_hook && reg >= 8 && reg <= 13) {\n' +
      '      memory_SyncRiot();\n      var charged = memory_pot_hook.pot(reg - 8, Riot.GetCycles());\n' +
      '      if (charged !== null) memory_ram[reg] = (memory_ram[reg] & 0x7f) | (charged ? 0x80 : 0);\n    }\n'],
    ['    if (address >= 0 && address <= 0xf) {\n      if (!lock) {\n', '    if (address >= 0 && address <= 0xf) {\n' +
      '      if (lock && address == 1 && memory_pot_hook) {\n        memory_SyncRiot();\n        memory_pot_hook.vblank(data & 0xFF, Riot.GetCycles());\n' +
      '      }\n      if (!lock) {\n'],
    ['export {', 'export {\n  SetPortHook,\n  SetPotHook,'],
  ]},
  // POKEY runs 113.5 of its clocks a line (the CPU's), two samples a line: a sample takes 56.75 clocks, 57, 57, 57 then 56, and not 57
  // every time (which played POKEY 0.44% sharp, about 8 cents above the TIA).
  {file: /[\\/]prosystem[\\/]Pokey\.js$/, edits: [
    ['var clock_count = new Array(0, 0, 0);', 'var clock_count = new Array(0, 0, 0);\nvar pokey_clockFraction = 0;'],
    ['    for (pcycles = 0; pcycles < (CYCLES_PER_SCANLINE / 8); pcycles++) {',
      '    pokey_clockFraction += CYCLES_PER_SCANLINE / 8;\n    var pcount = Math.floor(pokey_clockFraction);\n' +
      '    pokey_clockFraction -= pcount;\n    for (pcycles = 0; pcycles < pcount; pcycles++) {'],
  ]},
  // A KIL opcode ($02 or $12, which 7800basic's crash screens end on) jams the CPU as on a real 6502: JS7800 ran on past it as a 1-byte
  // no-op into whatever followed. The program counter stays on it; ProSystem's cpu_Step then runs nothing and takes no interrupt, while
  // MARIA goes on; loading or resetting the cartridge (Sally's reset) frees it. worker-entry.js reports the crash (the 'crash' message).
  {file: /[\\/]prosystem[\\/]Sally\.js$/, edits: [
    ['function sally_Reset() {\n', 'var sally_jammed = false;\nfunction IsSallyJammed() {\n  return sally_jammed;\n}\n\n' +
      'function sally_Reset() {\n  sally_jammed = false;\n'],
    ['    case 0x02:\n//console.log(\'unmapped opcode', '    case 0x02:\n      sally_jammed = true;\n      sally_pc.setW(opcodeMem);\n' +
      '//console.log(\'unmapped opcode'],
    ['  GetSallyPC\n}', '  GetSallyPC,\n  IsSallyJammed\n}'],
  ]},
  // The debug info's CPU time (worker-entry.js): each instruction's address (-1 for an interrupt's start) and the clocks it took.
  {file: /[\\/]prosystem[\\/]ProSystem\.js$/, edits: [
    ['  var cycles;\n  if (nmi_pending) {\n', '  var cycles;\n  if (Sally.IsSallyJammed()) {\n    nmi_pending = false;\n' +
      '    nmi_after_next_instruction = false;\n    cycles = 2;\n  } else if (nmi_pending) {\n'],
    ['function cpu_Step() {\n  var start = prosystem_cycles;\n', 'var cpu_step_hook = null;\nfunction SetCpuStepHook(hook) {\n' +
      '  cpu_step_hook = hook;\n}\n\nfunction cpu_Step() {\n  var start = prosystem_cycles;\n' +
      '  var step_pc = cpu_step_hook && !nmi_pending ? Sally.GetSallyPC().getW() : -1;\n'],
    ['  prosystem_cycles += (cycles << 2) + (Memory.GetSlowAccesses() << 1);\n',
      '  prosystem_cycles += (cycles << 2) + (Memory.GetSlowAccesses() << 1);\n' +
      '  if (cpu_step_hook) cpu_step_hook(step_pc, prosystem_cycles - start);\n'],
    ['export {', 'export {\n  SetCpuStepHook,'],
  ]},
];

const js7800Plugin = {
  name: 'js7800',
  setup(build) {
    // 'js7800/...' is a file of the checkout's src/js.
    build.onResolve({filter: /^js7800\//}, (args) => ({path: path.join(sourceJs, args.path.slice('js7800/'.length))}));
    // The page modules the core imports are swapped for the stubs.
    build.onResolve({filter: /\.js$/}, (args) => {
      if (!args.importer || args.importer.startsWith(__dirname)) return undefined;
      const full = path.resolve(args.resolveDir, args.path);
      const stub = STUBS.find((entry) => entry.match.test(full));
      return stub ? {path: path.join(__dirname, 'stubs', stub.file)} : undefined;
    });
    // The core files that are changed (see PATCHES).
    build.onLoad({filter: /[\\/]prosystem[\\/](Riot|Memory|Tia|ProSystem|Pokey|Sally)\.js$/}, (args) => {
      const patch = PATCHES.find((entry) => entry.file.test(args.path));
      if (!patch) return undefined;
      let text = fs.readFileSync(args.path, 'utf8').replace(/\r\n/g, '\n');
      patch.edits.forEach(([from, to]) => {
        const at = text.indexOf(from);
        if (at === -1 || text.indexOf(from, at + 1) !== -1) throw new Error(`${path.basename(args.path)}: the text to change is not there once: ${from}`);
        text = text.replace(from, to);
      });
      return {contents: text, loader: 'js'};
    });
    // The palettes are imported as data URLs (Palette.FromBase64 reads what follows the comma).
    build.onLoad({filter: /\.pal$/}, (args) => ({
      contents: 'export default ' + JSON.stringify('data:application/octet-stream;base64,' +
        fs.readFileSync(args.path).toString('base64')) + ';',
      loader: 'js',
    }));
  },
};

const commit = (() => {
  try {
    return require('child_process').execFileSync('git', ['-C', source, 'rev-parse', 'HEAD']).toString().trim();
  } catch (error) {
    return 'unknown';
  }
})();

fs.mkdirSync(outDir, {recursive: true});
esbuild.build({
  entryPoints: [path.join(__dirname, 'worker-entry.js')],
  outfile: path.join(outDir, 'js7800-worker.js'),
  bundle: true,
  platform: 'browser',
  format: 'iife',
  minify: true,
  logLevel: 'info',
  // The core's bupchip code (only for BupChip cartridges) is written for a page.
  define: {window: 'self'},
  // ProSystem's progress messages (dozens for each cartridge) are left out; errors stay.
  pure: ['console.log'],
  plugins: [js7800Plugin],
  banner: {js: '/* JS7800 (GPL v2, https://github.com/raz0red/js7800, commit ' + commit + ') with ' +
    'tools/js7800/worker-entry.js - built by tools/js7800/build.js. Licenses: LICENSE and ' +
    'LICENSE-third-party in this folder. */'},
}).then(() => {
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(outDir, 'LICENSE'));
  fs.copyFileSync(path.join(source, 'LICENSE-third-party'), path.join(outDir, 'LICENSE-third-party'));
  fs.writeFileSync(path.join(outDir, 'SOURCE.txt'), [
    'js7800-worker.js is JS7800 (https://github.com/raz0red/js7800), commit ' + commit + ',',
    'built together with tools/js7800/worker-entry.js and tools/js7800/stubs of the VCS Game Maker',
    'repository by tools/js7800/build.js. It is under the GNU General Public License, version 2 or',
    'later (LICENSE); the parts JS7800 is made from are listed in LICENSE-third-party.',
    '',
    'To build it again: clone https://github.com/raz0red/js7800, check out the commit above, and',
    'run `npm run build:js7800 -- <folder of the clone>` in the VCS Game Maker repository.',
    '',
  ].join('\n'));
}).catch(() => process.exit(1));
