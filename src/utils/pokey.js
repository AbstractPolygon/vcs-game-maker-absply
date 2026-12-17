'use strict';

// The POKEY chip a cartridge of the second console can have (the POKEY sound option): four channels, each a divider of a 64 kHz clock
// (AUDF, 0 to 255) and a control byte (AUDC: the waveform in the high three bits, the volume in the low four). The build finds the chip
// when the game starts (7800basic's "set pokeysupport on", at $450 or $4000); see generators/b7800/sound.js for what the ROM plays, and
// renderPokeySamples below for the previews of the Sound and Music tabs.

import {frequencyForTia} from './dpc-sound';

export const POKEY_CPU_CLOCK = 1789772.5;
// The clock the channels count down from (AUDCTL 0: the 64 kHz one, the CPU's clock over 28).
export const POKEY_CLOCK = POKEY_CPU_CLOCK / 28;

// The waveforms (AUDC's high bits): cycles is how many times the divider runs out in one period of the sound (2 for a square wave), which
// gives the pitch of a note; tia is the TIA's sound types that sound the most like it, for the TIA when there is no POKEY.
export const POKEY_WAVES = [
  {value: 0xA0, text: 'Pure tone', cycles: 2, tia: [4, 12]},
  {value: 0xC0, text: 'Buzzy (4-bit)', cycles: 15, tia: [1]},
  {value: 0x20, text: 'Rough (5-bit)', cycles: 31, tia: [7]},
  {value: 0x40, text: 'Rough buzz (4 and 5-bit)', cycles: 15, tia: [2]},
  {value: 0x80, text: 'Noise (17-bit)', cycles: 2, tia: [8]},
  {value: 0x00, text: 'Crackle (5 and 17-bit)', cycles: 2, tia: [8]},
];
const waveByValue = new Map(POKEY_WAVES.map((wave) => [wave.value, wave]));

// The waveform nearest each TIA sound type, for a card with no waveform set.
const WAVE_FOR_AUDC = {0: 0xA0, 1: 0xC0, 2: 0x40, 3: 0x40, 4: 0xA0, 5: 0xA0, 6: 0x20, 7: 0x20, 8: 0x80, 9: 0x20, 10: 0x20, 11: 0xA0,
  12: 0xA0, 13: 0xA0, 14: 0x40, 15: 0x40};

// A card's waveform on POKEY: the one set on it (pokeyWave), or the one nearest its TIA sound type (percussion is noise, unless it is buzzy).
export const pokeyWaveOf = (sound) => {
  if (!sound) return 0xA0;
  const chosen = Number(sound.pokeyWave);
  if (sound.pokeyWave !== undefined && sound.pokeyWave !== null && waveByValue.has(chosen)) return chosen;
  const audc = Math.round(Number(sound.audc) || 0);
  if (sound.isPercussion && audc !== 1) return 0x80;
  return WAVE_FOR_AUDC[audc] !== undefined ? WAVE_FOR_AUDC[audc] : 0xA0;
};

const cyclesOf = (wave) => (waveByValue.get(Number(wave)) || waveByValue.get(0xA0)).cycles;

// The AUDF that plays a pitch (Hz) with a waveform. A pitch under the lowest one the divider reaches plays an octave higher (or more).
export const pokeyAudfFor = (hz, wave) => {
  let f = Number(hz) || 0;
  if (f <= 0) return 0;
  const cycles = cyclesOf(wave);
  let n = POKEY_CLOCK / (cycles * f) - 1;
  while (n > 255.5) {
    f *= 2;
    n = POKEY_CLOCK / (cycles * f) - 1;
  }
  return Math.max(0, Math.min(255, Math.round(n)));
};

// The pitch (Hz) an AUDF plays with a waveform.
export const pokeyHzFor = (audf, wave) => POKEY_CLOCK / (cyclesOf(wave) * (Math.max(0, Math.min(255, Number(audf) || 0)) + 1));

// The TIA sound type and frequency nearest a POKEY sound: what the game plays on the TIA when the console has no POKEY.
export const tiaForPokey = (hz, wave, config = {}) => {
  const types = (waveByValue.get(Number(wave)) || waveByValue.get(0xA0)).tia;
  let best = null;
  types.forEach((audc) => {
    for (let audf = 0; audf <= 31; audf++) {
      // (AUDF 0 of types 4 and 5 is silent.)
      if ((audc === 4 || audc === 5) && audf === 0) continue;
      const f = frequencyForTia(audc, audf, config);
      if (!(f > 0) || !(hz > 0)) continue;
      const distance = Math.abs(Math.log2(f / hz));
      if (!best || distance < best.distance) best = {audc, audf, distance};
    }
  });
  if (best) return {audc: best.audc, audf: best.audf};
  // (A noise type has no pitch the table knows: a higher sound gets a smaller divider.)
  const audf = hz > 0 ? Math.max(0, Math.min(31, Math.round(31440 / (hz * 2)) - 1)) : 31;
  return {audc: types[0], audf};
};

// ---------------------------------------------------------------- The previews
// The bits of POKEY's three noise counters (4, 5 and 17 bits), one period each; they run at the CPU's clock.
const lfsr = (bits, taps) => {
  const length = (1 << bits) - 1;
  const out = new Uint8Array(length);
  let state = length;
  for (let i = 0; i < length; i++) {
    out[i] = state & 1;
    const feedback = taps.reduce((bit, tap) => bit ^ ((state >> tap) & 1), 0);
    state = (state >> 1) | (feedback << (bits - 1));
  }
  return out;
};
let polys = null;
const polyBits = () => {
  if (!polys) polys = {poly4: lfsr(4, [0, 1]), poly5: lfsr(5, [0, 2]), poly17: lfsr(17, [0, 5])};
  return polys;
};

// The samples (-0.5 to 0.5) of a channel at sampleRate: wave is AUDC's high bits, frequencyForFrame and volumeForFrame give each frame's pitch
// (Hz, 0 for silence) and volume (0-15), framesPerSecond the frames a second. The divider and the noise counters are stepped as the chip
// steps them, so the pitches are the ones the ROM's AUDF values play.
export const renderPokeySamples = ({wave, frequencyForFrame, volumeForFrame, seconds, sampleRate, framesPerSecond = 60}) => {
  const {poly4, poly5, poly17} = polyBits();
  const count = Math.max(1, Math.ceil(seconds * sampleRate));
  const out = new Float32Array(count);
  const cyclesPerSample = POKEY_CPU_CLOCK / sampleRate;
  const cyclesPerFrame = POKEY_CPU_CLOCK / framesPerSecond;
  const gate5 = !(wave & 0x80);
  const pure = !!(wave & 0x20);
  const four = !!(wave & 0x40);
  let output = 0;
  let next = 0;
  let frame = -1;
  let period = 0;
  let volume = 0;
  for (let i = 0; i < count; i++) {
    const cycle = i * cyclesPerSample;
    const nowFrame = Math.floor(cycle / cyclesPerFrame);
    if (nowFrame !== frame) {
      frame = nowFrame;
      const hz = frequencyForFrame(frame);
      period = hz > 0 ? (pokeyAudfFor(hz, wave) + 1) * 28 : 0;
      volume = Math.max(0, Math.min(15, Number(volumeForFrame(frame)) || 0));
      if (next < cycle) next = cycle;
    }
    if (period) {
      while (next <= cycle) {
        const at = Math.floor(next);
        if (!gate5 || poly5[at % poly5.length]) {
          if (pure) output ^= 1;
          else output = four ? poly4[at % poly4.length] : poly17[at % poly17.length];
        }
        next += period;
      }
    }
    // (Around 0, as the DPC+ chip's preview: -0.5 to 0.5 at full volume.)
    out[i] = (output - 0.5) * volume / 15;
  }
  return out;
};
