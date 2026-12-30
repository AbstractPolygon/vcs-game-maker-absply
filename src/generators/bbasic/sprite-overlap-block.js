'use strict';

import {overlapAnswerRef} from './sprite-overlap';

export default (Blockly) => {
  Blockly.BBasic.forBlock['sprite_overlap_event'] = function(block) {
    return [overlapAnswerRef(Blockly, block), Blockly.BBasic.ORDER_ATOMIC];
  };
};
