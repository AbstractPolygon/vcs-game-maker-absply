'use strict';

// The Picture blocks of a second console project (asked 2026-12-17): show a picture of the Pictures tab (utils/pictures-7800.js) at a
// place on the screen, drawn every frame behind the sprites until it is hidden (generators/b7800/pictures.js). Not in the 2600 toolbox.
import * as Blockly from 'blockly/core';
import {PICTURE_ICON} from './icon';
import {usePicturesStorage} from '../hooks/project';
import {processPicturesStorageDefaults} from '../utils/pictures-7800';

export const PICTURE_COLOR = '#e53935';

// The pictures, for the dropdowns (made again each time one opens, so a renamed, added or deleted picture shows).
export const buildPictureOptions = () => {
  try {
    const {pictures} = processPicturesStorageDefaults(usePicturesStorage());
    return pictures.length ? pictures.map(({id, name}) => [name || `Picture ${id}`, `${id}`]) : [['(no pictures yet)', '1']];
  } catch (e) {
    console.error('Failed to list picture options', e);
    return [['Error', '1']];
  }
};

Blockly.Blocks['picture_show'] = {
  init: function() {
    this.appendDummyInput().appendField(`${PICTURE_ICON} Show picture`).appendField(new Blockly.FieldDropdown(buildPictureOptions), 'PICTURE');
    this.appendValueInput('X').setCheck('Number').appendField('at x');
    this.appendValueInput('Y').setCheck('Number').appendField('y');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(PICTURE_COLOR);
    this.setTooltip('Shows a picture of the Pictures tab with its top left corner at x (0 to 159 across the screen) and y (the line, 0 at ' +
      'the top), behind the sprites, every frame until a Hide picture block hides it. Showing it again moves it.');
  },
};

Blockly.Blocks['picture_hide'] = {
  init: function() {
    this.appendDummyInput().appendField(`${PICTURE_ICON} Hide picture`).appendField(new Blockly.FieldDropdown(buildPictureOptions), 'PICTURE');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(PICTURE_COLOR);
    this.setTooltip('Stops drawing a picture shown by a Show picture block.');
  },
};
