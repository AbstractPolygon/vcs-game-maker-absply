'use strict';

import Vue from 'vue';
import VueCompositionApi, {ref} from '@vue/composition-api';

Vue.use(VueCompositionApi);

// The variables of the last successful build: where each one lives in RAM, for the emulator's debug
// info. Kept in a module by itself, like rom-capacity.js, so the builder can set it without an import
// cycle. Each entry is {name, address, owner} with owner 'user', 'block' or 'system' (who asked for it).
const debugVariables = ref([]);

// Addresses from here are bytes of the DPC+ display memory (the emulator reads them from the cartridge, not the bus).
export const DISPLAY_RAM_BASE = 0x10000;
const DISPLAY_RAM_TABLES = ['PF1L', 'PF2L', 'PF1R', 'PF2R', 'PFCOLS', 'BKCOLS'];

export const useDebugVariables = () => debugVariables;

export const setDebugVariables = (value) => {
  debugVariables.value = value;
};

// The variable and the bit that say the Title Screen loop is running ({name, bit}, null when the project has no title screen), for the
// emulator's debug info.
const debugTitleLoop = ref(null);

export const useDebugTitleLoop = () => debugTitleLoop;

export const setDebugTitleLoop = (value) => {
  debugTitleLoop.value = value;
};

// The variables a build names (see computeVariableUsage in hooks/rom.js), with the address DASM gave each
// one. A variable that shares a slot with another (see titleSharedSlots in generators/bbasic.js) is listed
// too, under the name it has.
export const collectDebugVariables = (variableUsage, symbolmap) => {
  if (!variableUsage || !symbolmap) return [];
  const found = new Map();
  // A variable in a DPC+ bonus slot has no symbol named for it in the assembly (the slot, var0 and so on, is the symbol), so the slot's
  // symbol gives the address when the name has none.
  const add = (name, owner, sharing = {}, slot = null) => {
    const address = symbolmap[name] !== undefined ? symbolmap[name] : slot ? symbolmap[slot] : undefined;
    if (!name || found.has(name) || address === undefined) return;
    found.set(name, {name, address, owner, ...sharing});
  };
  // The DPC+ bonus slots (var0 to var8 and the bytes of the unused virtual sprites) hold variables too, like the shared byte
  // of the flag bits (a Boolean each).
  [...(variableUsage.letterAssignments || []), ...(variableUsage.superchipAssignments || []),
    ...(variableUsage.dpcPlusAssignments || [])].forEach((assignment) => {
    const owner = assignment.isUserVariable ? 'user' : 'block';
    const sharedWith = assignment.sharedWith || [];
    // The title screen names that live in this variable's slot while the title screen kernel runs.
    add(assignment.name, owner, sharedWith.length ? {sharedWith} : {}, assignment.slot);
    sharedWith.forEach((name) => add(name, 'block', {hostName: assignment.name}, assignment.slot));
  });
  (variableUsage.systemAssignments || []).forEach((assignment) => add(assignment.name, 'system'));
  // A variable kept in the DPC+ display memory is not in the 6507's address space: its address is DISPLAY_RAM_BASE plus its place in the
  // cartridge's 4K of display memory, which is where the table of its area starts (a symbol of the assembly; the last table does not start
  // on a page, the score digits come before it) and then 128 bytes in, plus the byte number.
  (variableUsage.displayRamAssignments || []).forEach((assignment) => {
    const table = DISPLAY_RAM_TABLES[assignment.area];
    const start = table && symbolmap[table] !== undefined ? symbolmap[table] & 0x0FFF : (6 + assignment.area) * 256;
    if (!assignment.name || found.has(assignment.name) || assignment.area === undefined) return;
    // (A byte of the DPC+ stack, area 6: from STACKbegin, with no half to skip.)
    const stack = assignment.area === 6;
    const stackStart = symbolmap.STACKbegin !== undefined ? symbolmap.STACKbegin & 0x0FFF : 12 * 256;
    found.set(assignment.name, {name: assignment.name, address: DISPLAY_RAM_BASE + (stack ? stackStart + assignment.byte : start + 128 + assignment.byte),
      owner: assignment.isUserVariable ? 'user' : 'block'});
  });
  // In memory address order, which is the order the debug overlay and its variable list show them in.
  return [...found.values()].sort((a, b) => a.address - b.address || a.name.localeCompare(b.name));
};

// A 7800 program's waits for the screen, as [[from, to]] address ranges (see idleRanges7800 below), for the 7800 emulator's debug info.
const debugIdle7800 = ref([]);

export const useDebugIdle7800 = () => debugIdle7800;

export const setDebugIdle7800 = (value) => {
  debugIdle7800.value = value;
};

// DASM's symbol file of a 7800 build (its lines "name address ..."), as {name: address}.
export const symbolsOf7800 = (text) => {
  const symbols = {};
  String(text || '').split(/\r?\n/).forEach((line) => {
    const m = /^(\S+)\s+([0-9a-fA-F]{4})\b/.exec(line);
    if (m) symbols[m[1]] = parseInt(m[2], 16);
  });
  return symbols;
};

// The variables of a 7800 build (see variableDims in generators/b7800.js: a to z, var0 to var99, the RAM from $2200 and the cartridge's),
// with the address each one has. A list is listed a byte at a time under the project's name for it (name[0], name[1] ...); a run of
// bytes the blocks keep, by its first.
export const collectDebugVariables7800 = (variableUsage, symbols) => {
  if (!variableUsage || !symbols) return [];
  const found = new Map();
  const add = (name, address, owner) => {
    if (!name || found.has(name) || address === undefined || Number.isNaN(address)) return;
    found.set(name, {name, address, owner});
  };
  ['letterAssignments', 'varSlotAssignments', 'extraRamAssignments', 'cartRamAssignments'].forEach((key) => {
    (variableUsage[key] || []).forEach((assignment) => {
      const run = /^(.*) \((\d+) bytes\)$/.exec(assignment.name || '');
      const name = run ? run[1] : assignment.name;
      const slot = String(assignment.slot || '');
      const address = symbols[name] !== undefined ? symbols[name] : slot.startsWith('$') ? parseInt(slot.slice(1), 16) : symbols[slot];
      if (address === undefined) return;
      const owner = assignment.isUserVariable || assignment.isList ? 'user' : 'block';
      if (run && assignment.isList) {
        for (let i = 0; i < Number(run[2]); i++) add(`${assignment.listName || name}[${i}]`, address + i, owner);
      } else {
        add(name, address, owner);
      }
    });
  });
  return [...found.values()].sort((a, b) => a.address - b.address || a.name.localeCompare(b.name));
};

// Where a 7800basic program waits for the screen (its std_routines.asm): drawscreen's two loops (lda visibleover, then bne or beq) and the
// loops of drawwait and drawoverwait (bit visibleover, then bmi or bpl), from a build's symbols. Each is two instructions, the first 2
// bytes long when visibleover is in the zero page (3 when not), the branch 2.
export const idleRanges7800 = (symbols) => {
  if (!symbols || symbols.visibleover === undefined) return [];
  const length = (symbols.visibleover < 0x100 ? 2 : 3) + 2;
  return ['drawscreenwait', 'visiblescreenstartedwait', 'drawwait', 'drawoverwait']
      .filter((name) => symbols[name] !== undefined)
      .map((name) => [symbols[name], symbols[name] + length]);
};
