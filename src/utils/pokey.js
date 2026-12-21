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
// gives the pitch of a note; tia is the TIA's sound types that sound the most like it, for the TIA when there is no POKEY. (Rough: the
// output flips at the 15 of each 31 run-outs the 5-bit counter lets through, an odd count, so it takes 62 for the wave to come back.)
export const POKEY_WAVES = [
  {value: 0xA0, text: 'Pure tone', cycles: 2, tia: [4, 12]},
  {value: 0xC0, text: 'Buzzy (4-bit)', cycles: 15, tia: [1]},
  {value: 0x20, text: 'Rough (5-bit)', cycles: 62, tia: [7]},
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

// The pitch (Hz) an AUDF plays with a waveform.
export const pokeyHzFor = (audf, wave) => POKEY_CLOCK / (cyclesOf(wave) * (Math.max(0, Math.min(255, Number(audf) || 0)) + 1));

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// Whether an AUDF plays a waveform as it should. The divider runs out every (AUDF + 1) * 28 clocks and the noise counters step every
// clock: a waveform made from the 4-bit counter (15 steps) reads only a few of its bits when AUDF + 1 shares a factor with 15 (3 or 5,
// a higher pitch or silence), and one gated by the 5-bit counter (31 steps) reads the same bit every time when AUDF + 1 is a multiple
// of 31 (silence, or a pure tone).
export const pokeyAudfPlays = (audf, wave) => {
  const n = Math.max(0, Math.min(255, Number(audf) || 0)) + 1;
  const w = Number(wave) & 0xE0;
  if (!(w & 0x20) && (w & 0x40) && gcd(n, 15) !== 1) return false;
  return (w & 0x80) || n % 31 !== 0;
};

// The AUDF that plays a pitch (Hz) with a waveform: the nearest one that plays the waveform as it should (pokeyAudfPlays). A pitch under
// the lowest one the divider reaches plays an octave higher (or more).
export const pokeyAudfFor = (hz, wave) => {
  let f = Number(hz) || 0;
  if (f <= 0) return 0;
  const cycles = cyclesOf(wave);
  while (POKEY_CLOCK / (cycles * f) - 1 > 255.5) f *= 2;
  let best = 0;
  let distance = Infinity;
  for (let audf = 0; audf <= 255; audf++) {
    if (!pokeyAudfPlays(audf, wave)) continue;
    const d = Math.abs(Math.log2(pokeyHzFor(audf, wave) / f));
    if (d < distance) {
      best = audf;
      distance = d;
    }
  }
  return best;
};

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
// The bits of POKEY's three noise counters (4, 5 and 17 bits), one period each, as the chip makes them (the 4 and 5-bit ones as
// ProSystem and the bundled emulator have them, 7 and 15 ones; the 17-bit one made as theirs is); they step at the CPU's clock.
const POLY4 = [1, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0];
const POLY5 = [0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1];
const poly17Bits = () => {
  const length = (1 << 17) - 1;
  const out = new Uint8Array(length);
  let state = length;
  for (let i = 0; i < length; i++) {
    const bit8 = ((state >> 8) & 1) ^ ((state >> 13) & 1);
    const bit = state & 1;
    state = (bit << 16) | (((state >> 1) & 0xff7f) | (bit8 << 7));
    out[i] = state & 1;
  }
  return out;
};
let polys = null;
const polyBits = () => {
  if (!polys) polys = {poly4: Uint8Array.from(POLY4), poly5: Uint8Array.from(POLY5), poly17: poly17Bits()};
  return polys;
};

// The samples (-0.5 to 0.5) of a channel at sampleRate: wave is AUDC's high bits, frequencyForFrame and volumeForFrame give each frame's pitch
// (Hz, 0 for silence) and volume (0-15), framesPerSecond the frames a second. The divider and the noise counters are stepped as the chip
// steps them, so the pitches are the ones the ROM's AUDF values play; a sample is the chip's output over its time (as the emulator mixes
// it), so a high note does not fold back into a lower one.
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
    const end = cycle + cyclesPerSample;
    const nowFrame = Math.floor(cycle / cyclesPerFrame);
    if (nowFrame !== frame) {
      frame = nowFrame;
      const hz = frequencyForFrame(frame);
      period = hz > 0 ? (pokeyAudfFor(hz, wave) + 1) * 28 : 0;
      volume = Math.max(0, Math.min(15, Number(volumeForFrame(frame)) || 0));
      // (The divider runs out on whole clocks.)
      if (next < cycle) next = Math.ceil(cycle);
    }
    let at = cycle;
    let high = 0;
    if (period) {
      while (next < end) {
        high += output * (next - at);
        at = next;
        if (!gate5 || poly5[next % poly5.length]) {
          if (pure) output ^= 1;
          else output = four ? poly4[next % poly4.length] : poly17[next % poly17.length];
        }
        next += period;
      }
    }
    high += output * (end - at);
    // (Around 0, as the DPC+ chip's preview: -0.5 to 0.5 at full volume.)
    out[i] = (high / cyclesPerSample - 0.5) * volume / 15;
  }
  return out;
};
