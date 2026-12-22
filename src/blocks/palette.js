import * as Blockly from 'blockly/core';
import {projectIs7800} from '../utils/console';

// The PXE kernel sends every color through a 256 byte table (PALETTE, in RAM at $0700) on its way to the TIA, so changing an entry changes
// every place that color is used.
Blockly.defineBlocksWithJsonArray([
  {
    'type': 'palette_set',
    'message0': 'PXE palette: show color %1 as %2',
    'args0': [
      {'type': 'input_value', 'name': 'INDEX', 'check': 'Number'},
      {'type': 'input_value', 'name': 'COLOR', 'check': 'Number'},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: shows one color as another everywhere.',
  },
  {
    'type': 'pxe_screen_mode',
    'message0': 'PXE screen: %1',
    'args0': [{'type': 'field_dropdown', 'name': 'MODE', 'options': [['score at the bottom', '0'], ['playfield drawn as a 48 pixel sprite', '1'], ['no score, picture to the bottom', '2']]}],
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: the screen mode (with or without the score bar, or a 48-pixel sprite).',
  },
  {
    'type': 'pxe_pf_scroll',
    'message0': 'PXE playfield scroll %1 by %2 pixels, %3',
    'args0': [
      {'type': 'field_dropdown', 'name': 'DIRECTION', 'options': [['left', 'left'], ['right', 'right']]},
      {'type': 'input_value', 'name': 'AMOUNT', 'check': 'Number'},
      {'type': 'field_dropdown', 'name': 'EDGE', 'options': [['stopping at the edges', 'stop'], ['going round', 'wrap']]},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: scrolls a wide playfield sideways.',
  },
  {
    'type': 'pxe_pf_scroll_to',
    'message0': 'PXE playfield scroll to column %1',
    'args0': [{'type': 'input_value', 'name': 'COLUMN', 'check': 'Number'}],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: shows a wide playfield from this column.',
  },
  {
    'type': 'pxe_pf_scroll_get',
    'message0': 'PXE playfield scroll column',
    'output': 'Number',
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: the playfield column at the left edge.',
  },
  {
    'type': 'pxe_pf_column_scroll',
    'message0': 'PXE playfield column group %1 show row %2 at the top',
    'args0': [
      {'type': 'input_value', 'name': 'GROUP', 'check': 'Number'},
      {'type': 'input_value', 'name': 'POSITION', 'check': 'Number'},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: the map row a column group starts at (parallax).',
  },
  {
    'type': 'pxe_pf_column_step',
    'message0': 'PXE playfield column group %1 row step %2',
    'args0': [
      {'type': 'input_value', 'name': 'GROUP', 'check': 'Number'},
      {'type': 'input_value', 'name': 'STEP', 'check': 'Number'},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: how fast a column group\'s rows go by.',
  },
  {
    'type': 'pxe_pf_column_row_get',
    'message0': 'PXE playfield column group %1 top row',
    'args0': [{'type': 'input_value', 'name': 'GROUP', 'check': 'Number'}],
    'inputsInline': true,
    'output': 'Number',
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: the map row at the top for a column group.',
  },
  {
    'type': 'palette_get',
    'message0': 'PXE palette: color %1 is shown as',
    'args0': [{'type': 'input_value', 'name': 'INDEX', 'check': 'Number'}],
    'inputsInline': true,
    'output': 'Number',
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: the color a color is shown as now.',
  },
  {
    'type': 'palette_is_pal',
    'message0': 'PXE console is PAL',
    'output': 'Boolean',
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'PXE only: true for PAL colors, false for NTSC.',
  },
]);

// The second console's palettes (eight, of three colors each, in the graphics chip's registers): a color changed while the game runs
// and read back (generators/b7800/blocks.js: the game keeps the 24 colors in RAM, as the color fades do).
Blockly.defineBlocksWithJsonArray([
  {
    'type': 'palette_7800_set',
    'message0': 'Set palette %1 color %2 to %3',
    'args0': [
      {'type': 'input_value', 'name': 'PALETTE', 'check': 'Number'},
      {'type': 'input_value', 'name': 'INDEX', 'check': 'Number'},
      {'type': 'input_value', 'name': 'COLOR', 'check': 'Number'},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'Changes one color of a palette while the game runs.',
  },
  {
    'type': 'palette_7800_get',
    'message0': 'Palette %1 color %2',
    'args0': [
      {'type': 'input_value', 'name': 'PALETTE', 'check': 'Number'},
      {'type': 'input_value', 'name': 'INDEX', 'check': 'Number'},
    ],
    'inputsInline': true,
    'output': 'Number',
    'colour': 'rgb(122, 76, 158)',
    'tooltip': 'The color a palette has as its color 1, 2 or 3 now.',
  },
]);

// On an Atari 7800 project the block is not the PXE kernel's: 7800basic tells a PAL console from an NTSC one when it starts (paldetected).
const initPaletteIsPal = Blockly.Blocks['palette_is_pal'].init;
Blockly.Blocks['palette_is_pal'].init = function() {
  initPaletteIsPal.call(this);
  if (!projectIs7800()) return;
  this.inputList[0].fieldRow[0].setValue('Console is PAL');
  this.setTooltip('True on a PAL console, false on NTSC.');
};
