import * as Blockly from 'blockly/core';

import {SPEECH_ICON} from './icon';
import {PICK_BY, appendIdInput, isIdMode, nameOrIdMixin, pickByField} from './name-or-id';
import {buildTextStringOptions, processTextStringsStorageDefaults} from './text-strings';
import {useTextStringsStorage} from '../hooks/project';
import {encodeSpeech, voiceBytes, voiceById} from '../utils/speakjet';
import {speechWordsFor} from '../utils/speakjet-text';
import {projectIs7800} from '../utils/console';
import {speakBytes, speechTimeHint} from '../utils/speech-preview';
import {speakJetEffectOptions} from '../utils/speakjet-codes';

const MODE_OPTIONS = [['now', 'now'], ['after the current phrase', 'after']];
const modeField = () => new Blockly.FieldDropdown(MODE_OPTIONS);

// The voices of the Voice tab, as the list of the blocks that say words ("Default", ...); read afresh each time (the storage is a computed over local
// storage, which is not reactive, see buildTextStringOptions).
const voicesOf = () => processTextStringsStorageDefaults(useTextStringsStorage()).voices;
const buildVoiceOptions = () => voicesOf().map((voice) => [voice.name || `Voice ${voice.id}`, `${voice.id}`]);
const voiceField = () => new Blockly.FieldDropdown(buildVoiceOptions);
// The say blocks: a voice of the Vox tab for the phrase, or the voice the chip is in already (0, the default).
const buildSayVoiceOptions = () => [['(current voice)', '0'], ...buildVoiceOptions()];
const sayVoiceField = () => new Blockly.FieldDropdown(buildSayVoiceOptions);
// The bytes of a phrase as a voice says it.
const voicedBytes = (voiceId, words) => [...voiceBytes(voiceById(voicesOf(), voiceId)), ...encodeSpeech(words).bytes];

// A small play button in a block: hears the phrase the block says.
const PLAY_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="white" ' +
    'fill-opacity="0.9"/><path d="M6 4.5v7l6-3.5z" fill="rgb(156,39,176)"/></svg>');
const playButton = (words, voiceId = () => null) => new Blockly.FieldImage(PLAY_ICON, 16, 16, 'Hear it', () => speakBytes(voicedBytes(voiceId(), words())));

// (The color of the Vox tab and of the Vox category of the toolbox: the AtariVox blocks sit in it.)
const SPEECH_COLOR = 'rgb(158, 157, 36)';

// The tooltip of a block that says a phrase: the text, and how long the phrase takes (once that is worked out: the first hover starts it).
const timedTooltip = (text, words) => () => {
  const base = typeof text === 'function' ? text() : text;
  let hint = null;
  try {
    hint = speechTimeHint(encodeSpeech(words()).bytes);
  } catch (e) {
    hint = null;
  }
  return hint ? `${base} ${hint}` : base;
};

// The AtariVox's SpeakJet speech chip (see generators/bbasic/speech.js). "say text" reads a message of the Text tab (turned into speech when
// the project is built, see utils/speakjet-text.js); "say phonemes" takes a phrase typed as SpeakJet words (see utils/speakjet.js).
// By name the message of the Text tab and the voice to say it in; by ID the message whose ID is a value (every message goes in the ROM as
// speech then, and it is said in the voice the chip is in).
Blockly.Blocks['speech_say_text'] = {
  ...nameOrIdMixin({
    name: (block) => block.appendDummyInput('TEXT_NAME')
        .appendField(new Blockly.FieldDropdown(buildTextStringOptions), 'TEXT_ID')
        .appendField('voice')
        .appendField(sayVoiceField(), 'VOICE'),
    id: (block) => appendIdInput(block, 'VALUE', 1),
  }),
  init: function() {
    this.appendDummyInput('PICK')
        .appendField(`${SPEECH_ICON} AtariVox say text`)
        .appendField(pickByField(), PICK_BY);
    this.updatePick_('name');
    this.appendDummyInput('END').appendField(modeField(), 'MODE')
        .appendField(playButton(() => {
          const strings = processTextStringsStorageDefaults(useTextStringsStorage());
          if (!isIdMode(this)) {
            const id = this.getFieldValue('TEXT_ID');
            return speechWordsFor(strings.textStrings.find((entry) => `${entry.id}` === `${id}`), strings);
          }
          // only a number typed in the block can be heard here (a variable has no value until the game runs)
          const target = this.getInputTargetBlock('VALUE');
          if (!target || target.type !== 'math_number') return '';
          return speechWordsFor(strings.textStrings.find((entry) => Number(entry.id) === Number(target.getFieldValue('NUM'))), strings);
        }, () => (isIdMode(this) ? null : this.getFieldValue('VOICE'))));
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip(() => (isIdMode(this) ? 'Speaks the Text tab message with this ID through an AtariVox.' :
        'Speaks a Text tab message through an AtariVox.'));
  },
};

Blockly.Blocks['speech_say'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SPEECH_ICON} AtariVox say phonemes`)
        .appendField(new Blockly.FieldTextInput('HE EH LE OWWW'), 'TEXT')
        .appendField('voice')
        .appendField(sayVoiceField(), 'VOICE')
        .appendField(modeField(), 'MODE')
        .appendField(playButton(() => this.getFieldValue('TEXT'), () => this.getFieldValue('VOICE')));
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Speaks a phrase of SpeakJet sounds through an AtariVox.');
  },
};

// One of the SpeakJet's sound effects (the words R0 to M2 of "AtariVox say phonemes"), picked from a list.
Blockly.Blocks['speech_effect'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SPEECH_ICON} AtariVox sound effect`)
        .appendField(new Blockly.FieldDropdown(speakJetEffectOptions), 'EFFECT')
        .appendField(modeField(), 'MODE')
        .appendField(playButton(() => this.getFieldValue('EFFECT')));
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Plays a SpeakJet sound effect through an AtariVox.');
  },
};

// A voice of the Vox tab (see generators/bbasic/speech.js): the chip goes into its volume, speed, pitch and bend, from the next phrase, in the queue of the
// speech blocks like a change of one control. By the list of the voices, or by the ID of the voice (the 'ID:n' on its card; a number or a variable).
Blockly.Blocks['speech_use_voice'] = {
  ...nameOrIdMixin({
    name: (block) => block.appendDummyInput('VOICE_NAME').appendField(voiceField(), 'VOICE'),
    id: (block) => appendIdInput(block, 'VALUE', 1),
  }),
  init: function() {
    this.appendDummyInput('PICK')
        .appendField(`${SPEECH_ICON} AtariVox use voice`)
        .appendField(pickByField(), PICK_BY);
    this.updatePick_('name');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip(() => (isIdMode(this) ? 'Sets the AtariVox voice with this ID.' :
        'Sets the AtariVox voice from the next phrase on.'));
  },
};

Blockly.Blocks['speech_say_number'] = {
  init: function() {
    this.appendValueInput('VALUE')
        .setCheck('Number')
        .appendField(`${SPEECH_ICON} AtariVox say number`);
    this.appendDummyInput().appendField(modeField(), 'MODE');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Speaks a number from 0 to 255 as words.');
  },
};

Blockly.Blocks['speech_voice'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SPEECH_ICON} AtariVox set`)
        .appendField(new Blockly.FieldDropdown([['volume (0-127)', 'volume'], ['speed (0-127)', 'speed'], ['pitch (0-255)', 'pitch'],
          ['bend (0-15)', 'bend']]), 'KIND')
        .appendField('to')
        .appendField(new Blockly.FieldNumber(90, 0, 255, 1), 'VALUE');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Changes the AtariVox voice from the next phrase on.');
  },
};

// The AtariVox's memory (see generators/bbasic/avox-memory.js).
Blockly.Blocks['avox_memory_save'] = {
  init: function() {
    this.appendValueInput('VALUE')
        .setCheck('Number')
        .appendField(`${SPEECH_ICON} AtariVox memory: save`);
    this.appendValueInput('SLOT')
        .setCheck('Number')
        .appendField('in slot');
    this.appendValueInput('FILE')
        .setCheck('Number')
        .appendField('of save file');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Saves a byte in a slot of the AtariVox memory. Do it between games.');
  },
};

Blockly.Blocks['avox_memory_load'] = {
  init: function() {
    this.appendValueInput('SLOT')
        .setCheck('Number')
        .appendField(`${SPEECH_ICON} AtariVox memory: load slot`);
    this.appendValueInput('FILE')
        .setCheck('Number')
        .appendField('of save file');
    this.appendDummyInput()
        .appendField('into')
        .appendField(new Blockly.FieldVariable('item'), 'VAR');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Loads a byte from a slot of the AtariVox memory. Do it once, not every frame.');
  },
};

Blockly.Blocks['avox_memory_check'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SPEECH_ICON} AtariVox memory: is there a memory? set`)
        .appendField(new Blockly.FieldVariable('item'), 'VAR');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Sets the variable to 1 when an AtariVox or SaveKey answers, else 0.');
  },
};

Blockly.Blocks['avox_highscore_add'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SPEECH_ICON} AtariVox high scores: add the score, set`)
        .appendField(new Blockly.FieldVariable('item'), 'VAR')
        .appendField('to its place');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Adds the score to the best scores table and sets the variable to its place (0: not in it).');
  },
};

Blockly.Blocks['avox_highscore_get'] = {
  init: function() {
    this.appendValueInput('PLACE')
        .setCheck('Number')
        .appendField(`${SPEECH_ICON} AtariVox high scores: put place`);
    this.appendDummyInput().appendField('of the table in the score');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Puts a score from the best scores table (1 is best) into the score.');
  },
};

Blockly.Blocks['avox_highscore_clear'] = {
  init: function() {
    this.appendDummyInput().appendField(`${SPEECH_ICON} AtariVox high scores: clear the table`);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Sets all 10 places of the best scores table in the AtariVox memory to 0.');
  },
};

// Save game and Load game: the variables of the Options tab's Saved variables list, all at once (see generators/bbasic/avox-memory.js and
// generators/b7800/blocks.js).
const savedWhere = () => (projectIs7800() ?
  'a SaveKey, AtariVox or High Score Cart' :
  'the AtariVox memory');
Blockly.Blocks['game_save'] = {
  init: function() {
    this.appendDummyInput().appendField('save game');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip(() => `Saves the Options tab's saved variables to ${savedWhere()}. Do it between games.`);
  },
};

Blockly.Blocks['game_load'] = {
  init: function() {
    this.appendDummyInput().appendField('load game');
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip(() => `Loads the Options tab's saved variables from ${savedWhere()}.`);
  },
};

Blockly.Blocks['speech_stop'] = {
  init: function() {
    this.appendDummyInput().appendField(`${SPEECH_ICON} AtariVox stop sending speech`);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(SPEECH_COLOR);
    this.setTooltip('Stops the phrase being sent and empties the queue.');
  },
};

Blockly.Blocks['speech_busy'] = {
  init: function() {
    this.appendDummyInput().appendField(`${SPEECH_ICON} AtariVox is still being sent a phrase`);
    this.setOutput(true, 'Boolean');
    this.setColour(SPEECH_COLOR);
    this.setTooltip('True while a phrase is being sent or waiting.');
  },
};

// The blocks that say a phrase tell, in their tooltip, how long it takes to speak.
const withTime = (type, words) => {
  const original = Blockly.Blocks[type].init;
  Blockly.Blocks[type].init = function() {
    original.call(this);
    this.setTooltip(timedTooltip(this.tooltip, () => words(this)));
  };
};
withTime('speech_say_text', (block) => {
  const strings = processTextStringsStorageDefaults(useTextStringsStorage());
  if (!isIdMode(block)) {
    const id = block.getFieldValue('TEXT_ID');
    return speechWordsFor(strings.textStrings.find((entry) => `${entry.id}` === `${id}`), strings);
  }
  const target = block.getInputTargetBlock('VALUE');
  if (!target || target.type !== 'math_number') return '';
  return speechWordsFor(strings.textStrings.find((entry) => Number(entry.id) === Number(target.getFieldValue('NUM'))), strings);
});
withTime('speech_say', (block) => block.getFieldValue('TEXT'));
withTime('speech_effect', (block) => block.getFieldValue('EFFECT'));
