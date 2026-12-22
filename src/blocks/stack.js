import * as Blockly from 'blockly/core';

// DPC+'s 256-byte variable stack: push a variable to put its value aside, pull it back later. That lets different
// screens or subroutines reuse the same variables without losing what they held. Other kernels have no such
// stack, so there these blocks do nothing.
Blockly.Blocks['variables_push'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('push')
        .appendField(new Blockly.FieldVariable('item'), 'VAR')
        .appendField('onto the stack');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('DPC+ only: pushes a variable on the stack.');
  },
};

Blockly.Blocks['variables_pull'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('pull')
        .appendField(new Blockly.FieldVariable('item'), 'VAR')
        .appendField('from the stack');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('DPC+ only: pulls the last pushed value back into the variable.');
  },
};

Blockly.Blocks['variables_keep_safe'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('keep')
        .appendField(new Blockly.FieldVariable('item'), 'VAR')
        .appendField('safe on the stack while');
    this.appendStatementInput('DO');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('DPC+ only: keeps the variable while the blocks inside reuse it.');
  },
};

Blockly.Blocks['variables_stack_position'] = {
  init: function() {
    this.appendDummyInput()
        .appendField('set the stack position to')
        .appendField(new Blockly.FieldNumber(255, 0, 255, 1), 'POSITION');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('variable_blocks');
    this.setTooltip('DPC+ only: moves the stack pointer (0 to 255).');
  },
};
