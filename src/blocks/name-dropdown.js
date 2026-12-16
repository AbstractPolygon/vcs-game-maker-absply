'use strict';

// The dropdowns that pick a name from the blocks on the canvas: Call subroutine (subroutine.js), Call function (function.js), Go to label
// (label.js) and the List item blocks (list.js). Each builds its options from the defining blocks each time it is asked, and accepts any value
// (see subroutine.js's acceptAnyDropdownValue); these are what they share.

/**
 * The workspace whose names a dropdown offers: the block's, or for a block in the toolbox flyout (a separate workspace, with none of the
 * defining blocks) the canvas the flyout belongs to.
 * @param {?Blockly.Block} block
 * @return {?Blockly.Workspace}
 */
export const nameWorkspaceOf = (block) => {
  const workspace = block && block.workspace;
  return workspace && workspace.isFlyout && workspace.targetWorkspace ? workspace.targetWorkspace : workspace;
};

/**
 * Sets a name dropdown's value with its options built again first (Blockly reads the options it cached when the value is shown), then redraws
 * it (see subroutine.js's setSubroutineDropdownValue for the whole story).
 * @param {!Blockly.Field} field
 * @param {string} value
 */
export const setNameDropdownValue = (field, value) => {
  field.getOptions();
  field.setValue(value);
  field.forceRerender();
};

/**
 * For a block in the toolbox flyout made with no name picked, the first name of the canvas. Its dropdown picked its value when the field was
 * made, before the field was on the block, so it had no workspace to read, and it showed "No ... defined" though the canvas has the defining
 * blocks. (On the canvas each kind's change listener fixes the name, and a field set in init there would fire a change before the block's
 * create event; a block dragged from the flyout takes the name it shows.)
 * @param {!Blockly.Block} block
 * @param {string} fieldName
 * @param {function(?Blockly.Workspace): !Array<string>} namesOf The names a workspace defines.
 */
export const pickFirstName = (block, fieldName, namesOf) => {
  if (!block.workspace || !block.workspace.isFlyout) return;
  const field = block.getField(fieldName);
  if (!field || field.getValue()) return;
  const names = namesOf(nameWorkspaceOf(block));
  if (names.length) setNameDropdownValue(field, names[0]);
};
