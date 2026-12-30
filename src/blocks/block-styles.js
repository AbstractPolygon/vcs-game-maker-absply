// The colors of the blocks and of the toolbox's categories (asked 2026-12-29: "do block styles"), each written here once, as the styles
// of the app's Blockly theme (components/ActionEditor.vue APP_BLOCKLY_THEME). A block names its style ('style' in a JSON definition,
// setStyle in code: `<name>_blocks`), a toolbox category its categorystyle (`<name>_category`). A block style gives its first color
// only: Blockly makes the other two from it as it does for a block given a color (see BlocklyComponent.vue's generateTertiaryColour_),
// so a block looks as it did with setColour. Every style, these and Blockly's Classic ones (logic_blocks, math_blocks, variable_blocks
// and the rest), follows the Desaturate Blockly block colors and Dark Mode settings (see BlocklyComponent.vue's validatedBlockStyle_
// patch). A name here must not be one of the Classic theme's (colour, list, logic, loop, math, procedure,
// text, variable, variable_dynamic, hat): it would take that style's place, and Blockly's blocks that use it would change color.

// Players 2 to 9 (DPC+ virtual sprites) each have a different color on the blocks that pick one, Player 0 red and Player 1 blue;
// PXE's Players 10 to 16 the shades of the first seven again, darker or lighter. A missile takes its player's color.
const PLAYER_COLOURS = {
  0: 'red', 1: 'blue', 2: '#2e9e4f', 3: '#8a5ac2', 4: '#d4a017', 5: '#17a2b8', 6: '#d6338a', 7: '#7a8c2c', 8: '#8d5a3b', 9: '#607d8b',
  10: '#1b7a3a', 11: '#6d3fa8', 12: '#b88a00', 13: '#0f7f92', 14: '#b02070', 15: '#5c6b1f', 16: '#6e4630',
};

const BLOCK_COLOURS = {
  ...Object.fromEntries(Object.entries(PLAYER_COLOURS).map(([number, colour]) => [`player${number}`, colour])),
  ball: '#ff8800',
  pool: '#3f7f93',
  // (The blocks of objects and the game in general: collisions, random numbers, the object blocks before an object is picked.)
  general: 'purple',
  priority: '#009688',
  background: '#ffa500',
  palette: 'rgb(122, 76, 158)',
  picture: '#e53935',
  scene: 'rgb(0, 137, 123)',
  sound: 'rgb(156, 39, 176)',
  music: 'rgb(255, 87, 34)',
  score: '#f2691e',
  speech: 'rgb(158, 157, 36)',
  text_minikernel: '#3F51B5',
  title: 'rgb(233, 30, 99)',
  data: 'rgb(121, 85, 72)',
  // (Events, loops of the app, labels and subroutines.)
  event: 'rgb(39, 176, 176)',
  function: 'rgb(0, 151, 167)',
  comment: '#BDBDBD',
};

export const BLOCK_STYLES = Object.fromEntries(Object.entries(BLOCK_COLOURS).map(([name, colour]) =>
  [`${name}_blocks`, {colourPrimary: colour}]));

// The style of Player `number` (0 to 16; another the color of Player 3, as before).
export const playerStyle = (number) => (PLAYER_COLOURS[number] ? `player${number}_blocks` : 'player3_blocks');

// The color a block style gives (as written above: a CSS color).
export const styleColour = (style) => BLOCK_COLOURS[String(style).replace(/_blocks$/, '')];

// The toolbox's categories (blockly-toolbox.xml.hbs): Logic, Loops, Math and Variables use the Classic theme's (logic_category and so on).
const CATEGORY_COLOURS = {
  input: 'green',
  title: 'rgb(103, 58, 183)',
  sprites: 'rgb(33, 150, 243)',
  pictures: BLOCK_COLOURS.picture,
  palettes: BLOCK_COLOURS.palette,
  playfield: 'rgb(255, 152, 0)',
  scene: BLOCK_COLOURS.scene,
  sound: BLOCK_COLOURS.sound,
  music: 'rgb(0, 188, 212)',
  score: BLOCK_COLOURS.score,
  vox: BLOCK_COLOURS.speech,
  pxe: BLOCK_COLOURS.palette,
  text_tab: BLOCK_COLOURS.title,
  data: BLOCK_COLOURS.data,
  event: BLOCK_COLOURS.event,
  comment: BLOCK_COLOURS.comment,
  prefabs: '#5ba6a6',
  // (The prefabs' drawers, blockly-toolbox-*.xml.)
  player0: BLOCK_COLOURS.player0,
  player1: BLOCK_COLOURS.player1,
  ball: BLOCK_COLOURS.ball,
  background: BLOCK_COLOURS.background,
};

export const CATEGORY_STYLES = Object.fromEntries(Object.entries(CATEGORY_COLOURS).map(([name, colour]) => [`${name}_category`, {colour}]));
