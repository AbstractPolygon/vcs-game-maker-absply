'use strict';

// The Save game and Load game blocks (blocks/speech.js): the variables they keep are the Options tab's Saved variables list
// (configuration savedVariables, their names), the same on every console. The Atari 7800's game ID (saveGameId7800, 4 hex digits) is
// 7800basic's set hssupport, the number a SaveKey, AtariVox or High Score Cart keeps the game's saves under.

// 7800basic's savememory and loadmemory take up to 25 variables.
export const MAX_SAVED_VARIABLES = 25;

// The names on the list, without repeats, up to the most.
export const savedVariableNames = (config) => [...new Set((config && Array.isArray(config.savedVariables) ? config.savedVariables : [])
    .filter((name) => typeof name === 'string' && name))].slice(0, MAX_SAVED_VARIABLES);

// The list's variables the workspace has (Blockly variables), in the list's order.
export const savedVariablesOf = (config, workspace) => savedVariableNames(config).map((name) => workspace.getVariable(name)).filter(Boolean);

// Whether a Save game or Load game block is on (blocks: the enabled blocks).
export const usesSaveGame = (blocks) => blocks.some((block) => block.type === 'game_save' || block.type === 'game_load');

// The game ID when none is typed: 4 hex digits from the project's title, so two projects seldom share one.
export const defaultSaveGameId = (title) => {
  let hash = 0x811c9dc5;
  for (const char of String(title || 'Untitled')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return ((hash ^ (hash >>> 16)) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
};

// The game ID of a configuration: the typed one when it is 4 hex digits, else the one from the title.
export const saveGameIdOf = (config) => {
  const typed = String((config && config.saveGameId7800) || '').trim().replace(/^\$/, '');
  return /^[0-9a-fA-F]{4}$/.test(typed) ? typed.toUpperCase() : defaultSaveGameId(config && config.projectTitle);
};
