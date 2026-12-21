'use strict';

import * as Blockly from 'blockly/core';
import {nameWorkspaceOf, pickFirstName, setNameDropdownValue} from './name-dropdown';

// Lists: a row of numbers with a fixed length, an item picked by an index that can be a variable (see generators/bbasic/list.js). A "List" block
// on the canvas names a list and says how many items it has; the item blocks pick the list from a dropdown of those names, as the Call block picks
// a subroutine (see blocks/subroutine.js, whose notes on the dropdown's cache apply here word for word).
export const LIST_STORAGE_NOTE = 'On DPC+ (127 playfield rows or fewer, no scrolling background) and PXE the items are in Display RAM; on the ' +
  'standard kernel, and on DPC+ otherwise, they take variable letters next to each other (a list of 8 takes 8 letters). The index is not checked: ' +
  'an index past the end reads or changes the byte after the list.';

Blockly.Blocks['list_define'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('List')
        .appendField(new Blockly.FieldTextInput('list1'), 'NAME')
        .appendField('with')
        .appendField(new Blockly.FieldNumber(8, 1, 128, 1), 'COUNT')
        .appendField('items');
    this.setStyle('variable_blocks');
    this.setTooltip('Makes a list of numbers (0 to 255), all 0 at the start; its items are numbered from 0. ' + LIST_STORAGE_NOTE);
  },
};

export const definedListNames = (workspace) => {
  if (!workspace) return [];
  return [...new Set(workspace.getBlocksByType('list_define', false).map((block) => block.getFieldValue('NAME')).filter(Boolean))];
};

/**
 * The names of the List blocks, for the dropdown (Blockly calls this with `this` bound to the field).
 * @return {!Array<!Array<string>>} Pairs of label and value.
 */
function buildListOptions() {
  // eslint-disable-next-line no-invalid-this
  const block = this.getSourceBlock && this.getSourceBlock();
  const names = definedListNames(nameWorkspaceOf(block));
  if (!names.length) return [['No lists defined', '']];
  return names.map((name) => [name, name]);
}

const LIST_USER_TYPES = ['list_set', 'list_change', 'list_get', 'list_length', 'list_copy', 'list_fill'];
// The fields that name a list (Copy list names two: the one it copies, FROM, and the one it copies into).
const LIST_FIELDS = ['LIST', 'FROM'];

const fixListNames = (workspace) => {
  const names = definedListNames(workspace);
  if (!names.length) return;
  LIST_USER_TYPES.forEach((type) => workspace.getBlocksByType(type, false).forEach((block) => LIST_FIELDS.forEach((name) => {
    const field = block.getField(name);
    if (!field) return;
    const current = block.getFieldValue(name);
    setNameDropdownValue(field, names.includes(current) ? current : names[0]);
  })));
};

// A List block renamed takes the item blocks that named it along.
const cascadeListRename = (workspace, event) => {
  if (event.type !== Blockly.Events.BLOCK_CHANGE || event.element !== 'field' || event.name !== 'NAME') return;
  if (!event.oldValue || !event.newValue || event.oldValue === event.newValue) return;
  const changed = workspace.getBlockById(event.blockId);
  if (!changed || changed.type !== 'list_define') return;
  LIST_USER_TYPES.forEach((type) => workspace.getBlocksByType(type, false).forEach((block) => LIST_FIELDS.forEach((name) => {
    if (block.getFieldValue(name) !== event.oldValue) return;
    const field = block.getField(name);
    if (field) setNameDropdownValue(field, event.newValue);
  })));
};

const ensureListListener = (workspace) => {
  if (!workspace || workspace.isFlyout || workspace.listNameListener_) return;
  workspace.listNameListener_ = true;
  workspace.addChangeListener((event) => {
    if (event.isUiEvent) return;
    cascadeListRename(workspace, event);
    fixListNames(workspace);
  });
  setTimeout(() => fixListNames(workspace), 0);
};

const acceptAnyDropdownValue = (newValue) => (newValue === undefined ? null : String(newValue));

const listField = (block) => {
  const field = new Blockly.FieldDropdown(buildListOptions);
  field.doClassValidation_ = acceptAnyDropdownValue;
  if (block.workspace) ensureListListener(block.workspace);
  return field;
};

// (The first list of the canvas for a block made with no list named, in the toolbox too: see blocks/name-dropdown.js.)
const pickFirstList = (block) => pickFirstName(block, 'LIST', definedListNames);

const ITEM_TOOLTIP = 'Items are numbered from 0. ' + LIST_STORAGE_NOTE;

Blockly.Blocks['list_set'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('set')
        .appendField(listField(this), 'LIST')
        .appendField('item');
    this.appendValueInput('INDEX').setCheck('Number');
    this.appendValueInput('VALUE').setCheck('Number').appendField('to');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('Sets an item of a list. ' + ITEM_TOOLTIP);
    pickFirstList(this);
  },
};

Blockly.Blocks['list_change'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('change')
        .appendField(listField(this), 'LIST')
        .appendField('item');
    this.appendValueInput('INDEX').setCheck('Number');
    this.appendValueInput('VALUE').setCheck('Number').appendField('by');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('Adds a number to an item of a list (it wraps past 255). ' + ITEM_TOOLTIP);
    pickFirstList(this);
  },
};

Blockly.Blocks['list_get'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(listField(this), 'LIST')
        .appendField('item');
    this.appendValueInput('INDEX').setCheck('Number');
    this.setInputsInline(true);
    this.setOutput(true, 'Number');
    this.setStyle('variable_blocks');
    this.setTooltip('An item of a list. ' + ITEM_TOOLTIP);
    pickFirstList(this);
  },
};

// The whole of a list at once (asked 2026-12-20: "copy or fill a list in one block"; on the second console 7800basic's memcpy and memset).
Blockly.Blocks['list_copy'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('copy list')
        .appendField(listField(this), 'FROM')
        .appendField('into')
        .appendField(listField(this), 'LIST');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('Copies the items of a list into another list, item 0 into item 0 and so on. When one list is longer, only as many items as ' +
      'the shorter one has are copied; the other items stay as they are.');
    // (In the toolbox: the first list into the second, when there are two.)
    pickFirstName(this, 'FROM', definedListNames);
    pickFirstName(this, 'LIST', (workspace) => definedListNames(workspace).slice(1).concat(definedListNames(workspace)));
  },
};

Blockly.Blocks['list_fill'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('fill list')
        .appendField(listField(this), 'LIST');
    this.appendValueInput('VALUE').setCheck('Number').appendField('with');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('Sets every item of a list to the same number (0 to 255).');
    pickFirstList(this);
  },
};

Blockly.Blocks['list_length'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('length of')
        .appendField(listField(this), 'LIST');
    this.setOutput(true, 'Number');
    this.setStyle('variable_blocks');
    this.setTooltip('How many items a list has (the number on its List block).');
    pickFirstList(this);
  },
};
