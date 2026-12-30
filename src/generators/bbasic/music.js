'use strict';

import {isPxe} from '../../utils/pxe';
import {is7800} from '../../utils/console';
import {SUBROUTINE_END_MARK, subroutineEndLabel} from './return-kind';
import {chipNoteRegister, collectChipChannels, createDpcPlusAudioPlan} from './dpcplus-audio';
import {chunk} from 'lodash';

import {findSongById, processSongsStorageDefaults, DEFAULT_PATTERN_STEPS, LENGTH_UNITS_PER_STEP, LANE_CHANNEL, songClips, clipParts,
  cutPattern} from '../../blocks/music';
import {functionCallDiscardVarName} from '../../blocks/function';
import {processSoundEffectsStorageDefaults, DEFAULT_ARPEGGIO_DIVISION, DEFAULT_NOISE_PRIORITY} from '../../blocks/soundfx';
import {MAX_DATA_TABLE_VALUES} from '../../blocks/data';
import {tvFramesPerSecond} from '../../utils/tv-standard';
import {useConfigurationStorage,
  useSoundEffectsStorage, useSongsStorage, loadMutedMusicTrackIds, loadSoloedMusicTrackIds,
  isMusicTrackMuted} from '../../hooks/project';
import {effectiveTempo} from '../../utils/music-playback';
import {buildEnvelopeCurve} from '../../utils/envelope';
import {frequencyForMidi} from '../../utils/dpc-sound';
import {settingsForChannel} from '../../utils/chip-settings';
import {buildVolumeStaircase} from '../../utils/staircase';
import {noteAudf, noteAudv, soundHasTunableNotes, rawFrequencyOf} from '../../utils/music-notes';
import {isVoiceInstrument} from '../../utils/note-speech';
import {isIdMode} from '../../blocks/name-or-id';
import {envelopeFlatOn, envelopeStartPosition, registerEnvelopeConfig, NO_ENVELOPE_SENTINEL, soundPitchValues,
  getEnvelopeConfigs} from './soundfx';
import {ARPEGGIO_PHASE_SEQUENCES, ENVELOPE_CHANGE_SENTINEL, INSTRUMENT_CHANGE_SENTINEL, LOOP_SENTINEL, MAX_ARPEGGIO_SPEED_FRAMES,
  MAX_EVENT_FRAMES, MAX_MUSIC_PAGES, MAX_SEQ_REPEAT_COUNT, MUSIC_PLAY_BY_ID_ARG, MUSIC_PLAY_BY_ID_NAME, MUSIC_PLAY_RESET_NAME,
  NOWATCH_MARKER, PACKED_DURATION_LIMIT, PAGE_BREAK_SENTINEL, REST_FLAG, SHORT_FORM_FLAG, SHORT_FORM_FRAMES, TUNED_PACKED_FLAG,
  UNPACKABLE_VOLUME, VOLUME_MARKER_BASE, WATCH_FLAG, arpTokenByte, musicArpBaseIntervalVarName, musicArpBasePhaseVarName,
  musicArpCounterPhaseVarName, musicArpCounterVarName, musicArpLengthTableName, musicArpStartTableName, musicArpTokenTableName,
  musicChannelActiveBit, musicCombinedSeqRepeatTableName, musicCombinedSeqTableName, musicDataTableName, musicEventFlagsOverflowVarName,
  musicFlagsVarName, musicIndexVarName, musicInstrumentArpIntervalTableName, musicInstrumentArpSpeedTableName,
  musicInstrumentPitchTableName, musicInstrumentTableName, musicInstrumentVolumeTableName, musicInstrumentWatchTableName,
  musicJustStoppedBit, musicJustStoppedSongVarName, musicLastAudcVarName, musicLoopBit, musicPageVarName, musicPausedBit,
  musicPlaySongResetName, musicPlayingBit, musicPosLayout, musicPosVarName, musicSeqLenTableName, musicSeqLenVarName, musicSeqPosVarName,
  musicSeqRepeatTableName, musicSeqRepeatVarName, musicSeqTableName, musicSongIndexVarName, musicSongSeqOffsetTableName, musicSpreadAt,
  musicSpreadBits, musicStartVarName, musicTimerVarName, repeatTableB} from './music-format';
export {MAX_SEQ_REPEAT_COUNT, MUSIC_PLAY_BY_ID_NAME, MUSIC_PLAY_RESET_NAME, MUSIC_SPREAD_FAMILY, musicArpBaseIntervalVarName,
  musicArpBasePhaseVarName, musicArpCounterPhaseVarName, musicArpCounterVarName, musicChannelActiveBit, musicEventFlagsOverflowVarName,
  musicFlagsVarName, musicIndexVarName, musicJustStoppedBit, musicJustStoppedSongVarName, musicLastAudcVarName, musicLoopBit,
  musicPageVarName, musicPausedBit, musicPlayByIdArgVarName, musicPlaySongResetName, musicPlayingBit, musicPosLayout, musicPosVarName,
  musicSeqLenVarName, musicSeqPosVarName, musicSeqRepeatVarName, musicSongIndexVarName, musicSpreadBits, musicSpreadPoolBits,
  musicStartVarName, musicTimerVarName} from './music-format';
import {musicSharedFields, musicSharedFieldRange, buildSharedPlayer} from './music-shared-player';
import {buildChannelPlayers} from './music-channel-player';

// Set by generators/bbasic.js for the length of a compile in which the DPC+ music chip plays the sounds (see
// generators/bbasic/dpcplus-audio.js), otherwise null. Under it AUDC is the waveform number, AUDF the pitch (an
// entry of the frequency table, a piano key for a note), and arpeggios are written out as the notes they flip between.
let dpcPlusPlan = null;
export const setMusicDpcPlusPlan = (plan) => {
  dpcPlusPlan = plan;
};
// The bits of the music flags byte the event watches can have (see resolveMusicEventFlags): bits 6 and 7, unless the chip's voices on
// channels 2 and 3 use them as their active bits, and the active bits of the channels of the shared player (a channel of it plays while
// its frames left are not 0, see musicStopTimerLine; sharedChannels: musicSharedGroup's channels).
const musicFlagsSpareBits = (sharedChannels = []) => [6, 7, 3, 4].filter((bit) => {
  const channel = {3: 0, 4: 1, 6: 2, 7: 3}[bit];
  if (sharedChannels.includes(`${channel}`)) return true;
  return channel >= 2 && !(dpcPlusPlan && dpcPlusPlan.isChannel(channel));
});
// Whether a channel's active bit is kept: the shared player's channels have none.
const musicHasActiveBit = (music, channel) => !(music.shared && music.shared.channels.includes(`${channel}`));
// The channel a track plays on: the chip's channels 2 and 3 only exist while the chip plays the sounds (any other channel
// number is channel 0), channel 1 is always the TIA's.
// A row set to "Any (lane)" (LANE_CHANNEL) plays on the channel of the lane its clip is on (lane, see songClips).
const trackChannel = (track, lane = 0) => {
  const channel = track.channel === LANE_CHANNEL ? Number(lane) || 0 : Number(track.channel) || 0;
  if (channel === 1) return 1;
  return channel >= 2 && dpcPlusPlan && dpcPlusPlan.isChannel(channel) ? channel : 0;
};
// The 2 or more notes of an arpeggio, as the events that are played one after the other: a flip is one event as long
// as the arpeggio speed (frames), and a pitch is the note's key plus the interval in semitones for the "alt" tokens
// and 12 more or less for an octave up or down.
const arpeggioToEvents = (event) => {
  const sequence = ARPEGGIO_PHASE_SEQUENCES[event.arpeggioRange] || ARPEGGIO_PHASE_SEQUENCES[0];
  const pitchOf = (token) => {
    const shift = (token.endsWith('A') ? event.arpeggioInterval : 0) + (token[0] === 'U' ? 12 : token[0] === 'D' ? -12 : 0);
    const id = Math.min(88, Math.max(1, event.audf + shift));
    if (dpcPlusPlan) dpcPlusPlan.useKey(id);
    return id;
  };
  const events = [];
  let remaining = event.frames;
  for (let phase = 0; remaining > 0; phase++) {
    const frames = Math.min(remaining, event.arpeggioSpeed);
    remaining -= frames;
    events.push({...event, audf: pitchOf(sequence[phase % sequence.length]), frames, arpeggioSpeed: 0,
      arpeggioInterval: 0, arpeggioRange: 0,
      // The envelope and the "note played" watch belong to the end and the start of the whole note.
      envelope: event.envelope && remaining === 0,
      notePlayedIndex: phase === 0 ? event.notePlayedIndex : 0,
      ...(remaining === 0 ? {} : {envelopeAttack: 0, envelopeDecay: 0, envelopeDecayEnd: 0, envelopeRelease: 0,
        envelopeSustainLength: 0, envelopeReleaseStart: 0, envelopeAttackEnd: 100})});
  }
  return events;
};

const framesPerSecond = () => tvFramesPerSecond(useConfigurationStorage().value || {}); // 60 for NTSC and PAL60, 50 for PAL

// Resolves every one-shot music event watch a project's  blocks
// reference - music_sequence_chip_finished (fires for ANY chip, no
// selection), music_sequence_chip_finished_by_id (one specific song+chip
// pair), music_sequence_chip_finished_current_song (one chip id, checked
// against EVERY song that happens to have a chip with that id, but only the
// one actually playing at the time ever fires it), AND
// music_note_played/_by_id (one watched instrument each, see
// notePlayedIndexById/resolveNotePlayedInstruments) - into ONE shared
// flag-bit assignment, reusing musicFlagsVarName's  2 spare bits (see
// musicFlagsSpareBits above - bits 0-5 are already claimed, see
// musicPlayingBit and friends) before ever reserving a new dev var. Sharing
// one pool across every watch TYPE (rather than each type exclusively
// owning its  separate spare-bit/overflow allocation, which is how this
// worked before note-played existed) means a project using, say, one
// chip-finished watch and one note-played watch together still costs
// nothing beyond musicFlagsVarName - previously the second watch TYPE
// would always cost a whole new dev var, even with spare bits
// sitting unused right next to it. Only once TOTAL distinct watches (of
// either type, combined) exceed 2 does this start assigning bits in
// musicEventFlagsOverflowVarName's  byte(s) instead (each still only
// reserved, via bbasic.js's  reserveDevVar, when actually needed).
//
// Every CHIP_ID field is a project-author-facing id (see the "ID: N" badge
// inside each Sequence chip in MusicEditor.vue), not the runtime sequence
// position generateMusicChecks actually tracks (seqPosVar) -
// resolveProjectMusic's "groups" drops the chip's  id entirely (see
// its  comment) since nothing at runtime needs it, so this resolves each
// watch back to its  compile-time INDEX within a song's (raw,
// storage-level, not yet resolveProjectMusic-processed) sequence array here,
// once, rather than needing any runtime lookup. A stale/deleted chip
// reference (findSongById fails, or the id doesn't match any current chip in
// ANY relevant song) is silently dropped - that watch's  flag is never
// reserved, so the event block's  generator (generateChipFinishedCheck
// below) falls through as a permanent no-op for it, matching how a dangling
// reference is already handled elsewhere in this file (e.g. resolvedSongs'
// stale-dropdown filter). A note-played watch whose instrument id
// never actually got assigned an index (stale reference, or nothing
// currently watches it) is likewise just absent from notePlayedFlags -
// music_note_played's  generator handles that the same "permanent no-op"
// way.
//
// Multiple event-block instances targeting the exact same watch (same
// song+chipId pair, same chipId for the current-song variant, or same
// instrument id for note-played) share one bit (deduped by key/id), same
// "don't reserve twice for the same thing" reasoning as
// collisionMovePlayers'  Set.
// Lowest-numbered channel a song actually uses is treated as the sole
// source of truth for any watch/check tied to that song - a song's two
// channels can advance past the same sequence position on different FRAMES
// (confirmed elsewhere this file - note-duration sums differ per channel),
// so reading/setting a flag from every channel would risk a mismatch a few
// frames wide. One well-defined channel avoids that entirely, at the cost
// of following that one channel's  note data specifically. Shared by
// resolveMusicEventFlags below (the one-shot "finished" watches) and the
// live "is playing" checks (music_sequence_chip_playing_by_id/
// _current_song), which need the exact same {songIndex, seqIndex,
// primaryChannel} resolution but without claiming a watch flag bit at all.
export const primaryChannelFor = (resolvedSong) => String(Math.min(...[...resolvedSong.channelsUsed]));

// "Chip ID" (both here and on the block's  field/tooltip) is the chip's
// CURRENT POSITION in the Sequence list (1 = first), matching the
// "ID: N" badge MusicEditor.vue now shows on each chip - deliberately NOT a
// permanent identity: reordering, inserting, or deleting chips changes
// which chip a given number refers to, at the user's  explicit request
// (an earlier version of this used each chip's  separate, permanent id
// field instead, which stayed pointed at the same chip regardless of
// reordering - reverted in favor of this simpler "number = current
// position" mental model). Out-of-range (chip deleted, or the number was
// never valid) resolves to -1, same as a not-found lookup always has.
export const chipIdToSeqIndex = (rawSong, chipId) => {
  const count = rawSong ? songClips(rawSong).length : 0;
  return chipId >= 1 && chipId <= count ? chipId - 1 : -1;
};
// Where a chip's (a clip's) events are told: the channel whose list has it and its place there (see clipPlaces in resolveProjectMusic), or null.
// For a song made before the playlist, the song's lowest channel and the chip's place in the sequence, as before.
const clipPlace = (resolvedSong, rawSong, chipId) => {
  const index = chipIdToSeqIndex(rawSong, chipId);
  return index === -1 ? null : (resolvedSong.clipPlaces || [])[index] || null;
};

export const resolveMusicEventFlags = (workspace, music, notePlayedIndexById = new Map(), sharedChannels = []) => {
  const spareBits = musicFlagsSpareBits(sharedChannels);
  // !!music gates this exactly like every other watch below already is
  // (each pairs/byChipId entry only resolves once resolvedSong is truthy) -
  // without it, a project with a "When a sequence chip has finished
  // playing" block AND "Mute all in-game audio" both on would still claim
  // a flag bit here, but bbasic.js's  musicFlagsVarName reservation is
  // gated behind this.projectMusic (null when muted), so nothing would
  // ever actually declare that dev var - confirmed as a real compile
  // failure (DASM: "Unknown Mnemonic" on the raw, never-aliased
  // "musicFlags" name leaking straight into the assembly).
  const usesGeneral = !!music && workspace.getAllBlocks(false)
      .some((block) => block.type === 'music_sequence_chip_finished');

  const seenPairKeys = [];
  const resolvedPairs = new Map();
  workspace.getAllBlocks(false)
      .filter((block) => block.type === 'music_sequence_chip_finished_by_id')
      .forEach((block) => {
        const songId = Number(block.getFieldValue('SONG'));
        const chipId = Number(block.getFieldValue('CHIP_ID'));
        const key = `${songId}:${chipId}`;
        if (resolvedPairs.has(key)) return;
        const rawSong = findSongById(songId);
        const seqIndex = chipIdToSeqIndex(rawSong, chipId);
        // Only actually included in the compiled ROM if resolveProjectMusic
        // itself decided to include this song (e.g. it's referenced by some
        // "Play song" block somewhere) - a chip-finished watch on a song
        // nothing ever plays has no runtime signal to hook into either.
        const resolvedSong = music && seqIndex !== -1 && music.songs.find((s) => `${s.songId}` === `${songId}`);
        const place = resolvedSong && clipPlace(resolvedSong, rawSong, chipId);
        if (!place) return;
        resolvedPairs.set(key, {
          songId, chipId, seqIndex: place.seqIndex, songIndex: resolvedSong.songIndex,
          primaryChannel: place.channel,
        });
        seenPairKeys.push(key);
      });

  // Same idea as resolvedPairs above, but keyed by chipId ALONE - checked
  // against every song that has a chip in that position (position is only
  // meaningful WITHIN one song's  Sequence list, not project-wide), each
  // its {songIndex, seqIndex, primaryChannel} occurrence sharing ONE
  // flag bit. At runtime only whichever song is actually playing can
  // ever satisfy any one occurrence's  songIndexVar gate, so this never
  // double-fires across songs despite watching more than one.
  const seenChipIds = [];
  const resolvedByChipId = new Map();
  workspace.getAllBlocks(false)
      .filter((block) => block.type === 'music_sequence_chip_finished_current_song')
      .forEach((block) => {
        const chipId = Number(block.getFieldValue('CHIP_ID'));
        if (resolvedByChipId.has(chipId)) return;
        const occurrences = [];
        (music ? music.songs : []).forEach((resolvedSong) => {
          const rawSong = findSongById(resolvedSong.songId);
          const seqIndex = chipIdToSeqIndex(rawSong, chipId);
          const place = seqIndex !== -1 && clipPlace(resolvedSong, rawSong, chipId);
          if (!place) return;
          occurrences.push({
            songId: resolvedSong.songId, songIndex: resolvedSong.songIndex, seqIndex: place.seqIndex,
            primaryChannel: place.channel,
          });
        });
        if (!occurrences.length) return;
        resolvedByChipId.set(chipId, {chipId, occurrences});
        seenChipIds.push(chipId);
      });

  const notePlayedIds = [...notePlayedIndexById.keys()];
  const totalSlots = (usesGeneral ? 1 : 0) + seenPairKeys.length + seenChipIds.length + notePlayedIds.length;
  if (totalSlots === 0) {
    return {general: null, pairs: new Map(), byChipId: new Map(), notePlayed: new Map(), overflowByteCount: 0};
  }
  // A generous sanity guard (4 overflow bytes' worth past the initial 2
  // free bits), not a real format limit - musicEventFlagsOverflowVarName
  // reserves exactly as many bytes as actually needed, so this only exists
  // to catch a pathological project rather than cap a reasonable one.
  const maxSlots = spareBits.length + 32;
  if (totalSlots > maxSlots) {
    throw new Error(`This project watches ${totalSlots} distinct music event conditions (sequence-chip- ` +
      `finished and note-played-by-instrument combined), but only ${maxSlots} are supported - try ` +
      'combining or removing some.');
  }
  let nextSlot = 0;
  const claimSlot = () => {
    const slot = nextSlot++;
    return slot < spareBits.length ?
      {varName: musicFlagsVarName(), bit: spareBits[slot]} :
      {
        varName: musicEventFlagsOverflowVarName(Math.floor((slot - spareBits.length) / 8)),
        bit: (slot - spareBits.length) % 8,
      };
  };

  const general = usesGeneral ? claimSlot() : null;
  const pairs = new Map();
  seenPairKeys.forEach((key) => pairs.set(key, {...resolvedPairs.get(key), ...claimSlot()}));
  const byChipId = new Map();
  seenChipIds.forEach((chipId) => byChipId.set(chipId, {...resolvedByChipId.get(chipId), ...claimSlot()}));
  const notePlayed = new Map();
  notePlayedIds.forEach((id) => notePlayed.set(id, claimSlot()));
  // How many musicEventFlagsOverflowVarName bytes actually got used - the
  // reservation site (bbasic.js, via reserveMusicDevVars) needs this to
  // reserve exactly that many, rather than re-deriving it by parsing
  // varName strings back apart.
  const overflowByteCount = Math.max(0, Math.ceil((nextSlot - spareBits.length) / 8));
  return {general, pairs, byChipId, notePlayed, overflowByteCount};
};

// The packed nibble baked into each note's  AUDV byte (see eventsToPages)
// is 4 bits (0-15), but 14, not 15, is the real ceiling: the packed byte is
// audv | (index << 4), and LOOP_SENTINEL/PAGE_BREAK_SENTINEL (254/255) sit
// right at the very top of the full byte range - index 15 combined with a
// full/near-full volume note (audv 14 or 15) would collide with one of
// them, corrupting the loop/page-advance detection entirely (confirmed by
// brute-forcing every audv/index combination). 0 is reserved to mean "no
// watched instrument" (every note not made by a watched instrument packs a
// plain 0 there, same as before this feature existed), leaving 1-14 as
// real, assignable watch indices.
export const MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS = 14;

// Resolves every "note played by instrument" watch a project's  blocks
// reference - music_note_played (dropdown) and music_note_played (by ID)
// (typed ID) - into one shared index-per-instrument assignment, used ONLY
// to bake each watched instrument's  compile-time-known index straight
// into every one of its  note events' AUDV byte (see eventsToPages),
// read back and compared once per new note fetched (see
// generateMusicChecks). This index is NOT also this watch's  runtime
// flag-bit position any more (an earlier version of this had it double as
// both, since nothing else competed for those bits) - see
// resolveMusicEventFlags'  notePlayed map for that now, which pools
// flag-bit assignment together with sequence-chip-finished's  watches
// instead of each feature exclusively owning a separate byte. Called
// BEFORE resolveProjectMusic (which needs the returned index map to
// actually pack the bytes), unlike resolveMusicEventFlags, which needs
// resolveProjectMusic's  result first.
//
// Each distinct instrument (deduped by id, watched by either block type
// with no distinction between them - both mean "this instrument") gets the
// next index in 1..MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS, in first-seen order.
export const resolveNotePlayedInstruments = (workspace) => {
  // Same "Mute all in-game audio" check resolveProjectMusic itself makes -
  // duplicated (rather than passed in) since this has to run BEFORE
  // resolveProjectMusic even exists (see this function's  comment above
  // for why). Without this, a muted project with any music_note_played/
  // _by_id block would still assign watch indices here, harmlessly on its
  // (nothing reads them without real music to pack), but
  // resolveMusicEventFlags would then also still claim flag bits for them
  // (it has no way to tell "assigned an index" apart from "worth a real
  // flag" otherwise) - same class of bug resolveMusicEventFlags'
  // usesGeneral check exists to avoid for sequence-chip-finished.
  const configurationStorage = useConfigurationStorage();
  if (((configurationStorage && configurationStorage.value) || {}).muteAllAudio) return new Map();

  const seenIds = [];
  workspace.getAllBlocks(false).forEach((block) => {
    if (block.type === 'music_note_played') seenIds.push(`${block.getFieldValue(isIdMode(block) ? 'INSTRUMENT_ID' : 'INSTRUMENT')}`);
  });
  // The AtariVox instruments (sound effects of the SpeakJet chip) that a note of any song uses are watched too: the music is silent for the
  // console at their notes and the program says the effect (see generateAvoxInstrumentChecks in speech.js), when the AtariVox is on.
  const watchConfig = (configurationStorage && configurationStorage.value) || {};
  // (A project for the 7800 is never PXE: the Kernel field is the 2600's.)
  if (watchConfig.enableAtariVox && (!isPxe(watchConfig) || is7800(watchConfig))) {
    const avoxIds = new Set(processSoundEffectsStorageDefaults(useSoundEffectsStorage()).soundEffects
        .filter((soundEffect) => soundEffect.isAtariVox).map((soundEffect) => `${soundEffect.id}`));
    if (avoxIds.size) {
      processSongsStorageDefaults(useSongsStorage()).songs.forEach((song) => (song.patterns || []).forEach((pattern) =>
        (pattern.tracks || []).forEach((track) => {
          if (avoxIds.has(`${track.soundEffectId}`) && (track.notes || []).length) seenIds.push(`${track.soundEffectId}`);
        })));
    }
  }
  const distinctIds = [...new Set(seenIds)];
  if (distinctIds.length > MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS) {
    throw new Error(`This project watches ${distinctIds.length} distinct "note played by instrument" ` +
      `conditions, but only ${MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS} are supported - try combining or ` +
      'removing some.');
  }
  const indexById = new Map();
  distinctIds.forEach((id, i) => indexById.set(id, i + 1));
  return indexById;
};


// A channel of the shared player plays while its frames left are not 0 (its driver tests them, not the active bit): stopped, they are
// set to 0 (the end of its list leaves them 0).
const musicStopTimerLine = (music, channel, resolveVar) => (music.shared && music.shared.channels.includes(channel) ?
  `${resolveVar(musicTimerVarName(channel))} = 0\n` : '');

// The arpeggio's start at a song's start: its step 0 and its countdown 1. A channel of the shared player (see musicSharedGroup) has the
// step in its pitch-and-step byte and the countdown in the spare bits of its page/position/repeats byte (posAdd: what the position's start
// adds for it; the byte written whole when it holds no position) or in a byte for it alone; any other channel the counter/phase byte.
const musicArpResetParts = (music, channel, resolveVar) => {
  if (!music.channelHasArpeggio[channel]) return {arpReset: '', posAdd: 0};
  if (!(music.shared && music.shared.channels.includes(`${channel}`))) {
    return {arpReset: `${resolveVar(musicArpCounterPhaseVarName(channel))} = 1\n`, posAdd: 0};
  }
  const layout = music.shared.layout;
  const basePhase = resolveVar(musicArpBasePhaseVarName(channel));
  const stepReset = `${basePhase} = ${basePhase} & 31\n`;
  if (layout.counterShift === null) return {arpReset: `${stepReset}${resolveVar(musicArpCounterVarName(channel))} = 1\n`, posAdd: 0};
  if (layout.packed) return {arpReset: stepReset, posAdd: 1 << layout.counterShift};
  return {arpReset: `${stepReset}${resolveVar(musicPosVarName(channel))} = ${1 << layout.counterShift}\n`, posAdd: 0};
};

// Builds a song's  reset subroutine body: resets every channel THAT SONG
// uses (index/timer/page/sequence-position/arpeggio state, marked active),
// and - only once relevant, see the two branches below - either shares this
// logic under MUSIC_PLAY_RESET_NAME (project's only song) or becomes one of
// several musicPlaySongResetName subroutines (2+ songs), in which case it
// ALSO explicitly clears the active bit of every channel THIS song does NOT
// use (a channel some other included song uses, but this one doesn't) - a
// real correctness gap the single-song version never had to consider, since
// every song used to be the only one: without this, switching from a song
// that used a channel to one that doesn't would leave that channel stuck
// "active," still reading stale data from whatever it was last playing.
// The repeat counters' start for a channel: the first entry's repeats, from the second table for channels 2 and 3 when there is one.
const firstRepeats = (song, channel) => ((Number(channel) >= 2 && song.sequenceRepeatPackedB) || song.sequenceRepeatPacked)[0] || 0;
// A packed channel's byte at the start of a song (see musicPosLayout): its start page, position 0, and the first entry's repeats left (the
// channel's nibble of firstRepeats: the low one for channels 0 and 2, the high one for 1 and 3).
const packedPosStart = (song, channel, layout) => {
  const repeats = Number(channel) % 2 ? firstRepeats(song, channel) >> 4 : firstRepeats(song, channel) & 15;
  return (song.channelStartPage[channel] || 0) | (layout.repBits ? repeats << layout.repShift : 0);
};
const buildMusicPlayResetBody = (Blockly, song, music) => {
  const resolveVar = (canonicalName) =>
    Blockly.BBasic.nameDB_.getName(canonicalName, Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const resolveRW = (canonicalName) => Blockly.BBasic.superchipRwPairs[canonicalName];
  const flagsVar = resolveVar(musicFlagsVarName());
  // song.totalSteps (real repeats included) is what actually determines
  // whether any position-tracking is needed at all - song.sequenceLength
  // alone (now a GROUP count, see resolveProjectMusic) would wrongly skip
  // it for a song with only one group that still repeats several times.
  const multiSeq = song.totalSteps > 1;
  return Object.entries(music.channelPages).map(([channel, pages]) => {
    // (The page the channel's list starts at: a list that starts with a rest, stored after the patterns, does not start at page 0.)
    const pageReset = pages.length > 1 && !music.posLayout[channel].packed ? `${resolveRW(musicPageVarName(channel)).write} = ${song.channelStartPage[channel] || 0}\n` : '';
    const seqReset = multiSeq ? `${resolveVar(musicSeqPosVarName(channel))} = 0\n` : '';
    // The first group's  repeat count, already packed for both channels
    // (see resolveProjectMusic's  sequenceRepeatPacked) - a plain full
    // overwrite, not a masked per-nibble update, since this is a fresh
    // reset (nothing worth preserving from whatever the shared byte held
    // before).
    const seqRepeatReset = multiSeq && music.hasRepeats ?
      `${resolveVar(musicSeqRepeatVarName(channel))} = ${firstRepeats(song, channel)}\n` : '';
    // Phase 0, counter 1 (see musicArpResetParts).
    const {arpReset, posAdd} = musicArpResetParts(music, channel, resolveVar);
    // (Packed: the page, position and repeats left in one byte.)
    const layout = music.posLayout[channel];
    const positionReset = layout.packed ? `${resolveVar(musicPosVarName(channel))} = ${packedPosStart(song, channel, layout) + posAdd}\n` :
      `${pageReset}${seqReset}${seqRepeatReset}`;
    return `${resolveRW(musicIndexVarName(channel)).write} = 0\n${positionReset}${arpReset}` +
      `${resolveVar(musicTimerVarName(channel))} = 1\n` +
      (musicHasActiveBit(music, channel) ? `${flagsVar}{${musicChannelActiveBit(channel)}} = 1\n` : '');
  }).join('') + musicSpreadResetLine(music, resolveVar) + (Blockly.BBasic.avoxVoiceResetLines ? Blockly.BBasic.avoxVoiceResetLines() : '');
};
// A song starting: no channel is owed a frame (see MUSIC_SPREAD_FAMILY).
const musicSpreadResetLine = (music, resolveVar) => {
  if (!music.spread) return '';
  const name = resolveVar(musicSpreadAt(music, 0).varName);
  const mask = music.shared.channels.slice(0, music.spreadSlots + 1).reduce((bits, _, slot) => bits | (1 << musicSpreadAt(music, slot).bit), 0);
  return `${name} = ${name} & ${255 ^ mask}\n`;
};

// Multi-song version of buildMusicPlayResetBody above - see its  comment
// for why every channel the project uses (not just this song's) needs
// visiting here, and why pageVar/seqPos are reset unconditionally (this
// song's  start page in the combined per-channel table is rarely 0 once
// an earlier song's pages already occupy the front of it, unlike the
// single-song case where it always was) rather than only when "needed" the
// way the single-song version still optimizes for.
const buildMusicPlaySongResetBody = (Blockly, song, music) => {
  const resolveVar = (canonicalName) =>
    Blockly.BBasic.nameDB_.getName(canonicalName, Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const resolveRW = (canonicalName) => Blockly.BBasic.superchipRwPairs[canonicalName];
  const flagsVar = resolveVar(musicFlagsVarName());
  const lines = music.channels.map((channel) => {
    if (!song.channelsUsed.has(Number(channel))) {
      return `${musicHasActiveBit(music, channel) ? `${flagsVar}{${musicChannelActiveBit(channel)}} = 0\n` : ''}${musicStopTimerLine(music, channel, resolveVar)}`;
    }
    // Phase 0, counter 1 (see musicArpResetParts).
    const {arpReset, posAdd} = musicArpResetParts(music, channel, resolveVar);
    // Already packed for both channels (see resolveProjectMusic's
    // sequenceRepeatPacked) - a plain full overwrite, not a masked
    // per-nibble update, same reasoning as buildMusicPlayResetBody's
    // identical line.
    const seqRepeatReset = music.hasRepeats ?
      `${resolveVar(musicSeqRepeatVarName(channel))} = ${firstRepeats(song, channel)}\n` : '';
    // pageVar only actually exists (see generateMusicChecks'  comment)
    // once this channel's  combined data spans more than one page -
    // writing to it otherwise would reference a dev var that was never
    // reserved at all.
    const pageReset = music.channelPages[channel].length > 1 && !music.posLayout[channel].packed ?
      `${resolveRW(musicPageVarName(channel)).write} = ${song.channelStartPage[channel]}\n` : '';
    // (Packed: the page, position and repeats left in one byte.)
    const layout = music.posLayout[channel];
    const positionReset = layout.packed ? `${resolveVar(musicPosVarName(channel))} = ${packedPosStart(song, channel, layout) + posAdd}\n` :
      `${pageReset}${resolveVar(musicSeqPosVarName(channel))} = 0\n${seqRepeatReset}`;
    return `${resolveRW(musicIndexVarName(channel)).write} = 0\n` +
      positionReset +
      arpReset +
      `${resolveVar(musicTimerVarName(channel))} = 1\n` +
      (musicHasActiveBit(music, channel) ? `${flagsVar}{${musicChannelActiveBit(channel)}} = 1\n` : '');
  }).join('');
  return `${resolveVar(musicSongIndexVarName())} = ${song.songIndex}\n` +
    (music.seqLenVar ? `${resolveVar(musicSeqLenVarName())} = ${Math.max(1, song.sequenceLength)}\n` : '') +
    lines + musicSpreadResetLine(music, resolveVar) + (Blockly.BBasic.avoxVoiceResetLines ? Blockly.BBasic.avoxVoiceResetLines() : '');
};

// Builds MUSIC_PLAY_BY_ID_NAME's  if-chain body (see its  comment).
// getSubroutineBank (not getCurrentBank) is used for the "from" bank here
// since this body is built directly from bbasic.js's init(), not walked via
// a block's  generator (which is what normally keeps currentEventName -
// and so getCurrentBank - accurate) - MUSIC_PLAY_BY_ID_NAME's  resolved
// bank IS this code's  bank, known directly without it.
const buildMusicPlayByIdBody = (Blockly, music) => {
  const argVar = MUSIC_PLAY_BY_ID_ARG;
  const fromBank = Blockly.BBasic.getSubroutineBank(MUSIC_PLAY_BY_ID_NAME);
  return music.songs.map((song) => {
    const targetName = musicPlaySongResetName(song.songIndex);
    const suffix = Blockly.BBasic.bankJumpSuffix(fromBank, Blockly.BBasic.getSubroutineBank(targetName));
    return `if ${argVar} = ${song.songId} then gosub ${targetName}${suffix} : return`;
  }).join('\n');
};

// Called from bbasic.js's init(), right after this.projectMusic is resolved
// above - mirrors RUN_ONCE_EDGE_RESET_NAME's  registration (see its
// comment) for why this happens in init() rather than left until this
// block's  generator runs: getSubroutineBank/generateRelocatedSections
// need every subroutine name known up front, same as any user-defined one.
//
// singleSongShared (see musicPlayResetShared in bbasic.js's init()) only
// matters for the ONE-song case below: whether MUSIC_PLAY_RESET_NAME is
// worth registering at all depends on how many "Play song" call sites
// target that one song (a single call site is cheaper left inline - see
// buildMusicPlayResetBody's  comment). The 2+-song case is unconditional
// - always registered once there's more than one song to choose between,
// regardless of how many call sites exist, since "Play song by ID" alone
// (even a single call site) can still need to dispatch among every song in
// storage (see resolveProjectMusic's  usesSongById comment).
export const registerMusicPlayResetSubroutine = (Blockly, singleSongShared) => {
  const music = Blockly.BBasic.projectMusic;
  if (!music) return;
  if (music.songs.length === 1) {
    if (singleSongShared) {
      Blockly.BBasic.subroutines[MUSIC_PLAY_RESET_NAME] = buildMusicPlayResetBody(Blockly, music.songs[0], music);
    }
    return;
  }
  music.songs.forEach((song) => {
    Blockly.BBasic.subroutines[musicPlaySongResetName(song.songIndex)] =
      buildMusicPlaySongResetBody(Blockly, song, music);
  });
  if (music.usesSongById) {
    Blockly.BBasic.subroutines[MUSIC_PLAY_BY_ID_NAME] = buildMusicPlayByIdBody(Blockly, music);
  }
};

// Matches ARPEGGIO_RANGE_* in blocks/soundfx.js by array index. Each token
// names one of the 6 pitch variants precomputed once per note-fetch (see
// generateMusicChecks): B=base, A=alt (base+interval), UB/UA=one octave up,
// DB/DA=one octave down. Played in order, one per arpeggioSpeed frames,
// looping back to the start once the sequence ends.
// The old single-stage Fade's  runtime lookup tables/dispatch code
// (previously here) were removed along with the rest of its code
// generation - see generateMusicChecks'  comment on its ADSR Envelope
// successor. Still fully implemented in git history.

// Every channel actually used by at least one note anywhere in the song -
// only those need a data table + dev vars; an unused channel costs nothing.
// (A row set to "Any (lane)" uses the lanes of its pattern's clips.)
export const musicChannelsUsedBySong = (song) => {
  const channels = new Set();
  const clips = songClips(song);
  (song.patterns || []).forEach((pattern) => {
    (pattern.tracks || []).forEach((track) => {
      if (!(track.notes || []).length) return;
      if (track.channel !== LANE_CHANNEL) {
        channels.add(trackChannel(track));
        return;
      }
      clips.filter((clip) => `${clip.patternId}` === `${pattern.id}`).forEach((clip) => channels.add(trackChannel(track, clip.lane)));
    });
  });
  return channels;
};

// What a song plays, pattern by pattern: one unit for each pattern its clips use, and for a pattern with rows set to "Any (lane)" one for
// each lane it is on (those rows play on another channel there), {key, pattern, lane}. The key names the unit's data. A clip cut short (see
// clipParts) plays a unit of the pattern cut where it ends (key: the pattern's and ~ the units it plays), after its whole plays if any.
const cutUnitKey = (key, cutUnits) => `${key}~${cutUnits}`;
const patternHasLaneRows = (pattern) => (pattern.tracks || []).some((track) => track.channel === LANE_CHANNEL && (track.notes || []).length);
const unitKeyOf = (pattern, lane) => (patternHasLaneRows(pattern) ? `${pattern.id}@${lane}` : `${pattern.id}`);
export const songUnits = (song) => {
  const units = new Map();
  songClips(song).forEach((clip) => {
    const pattern = (song.patterns || []).find(({id}) => `${id}` === `${clip.patternId}`);
    if (!pattern) return;
    const key = unitKeyOf(pattern, clip.lane);
    const {whole, cutUnits} = clipParts(song, clip, pattern);
    if (whole && !units.has(key)) units.set(key, {key, pattern, lane: clip.lane});
    if (cutUnits && !units.has(cutUnitKey(key, cutUnits))) {
      units.set(cutUnitKey(key, cutUnits), {key: cutUnitKey(key, cutUnits), pattern: cutPattern(pattern, cutUnits), lane: clip.lane});
    }
  });
  return [...units.values()];
};

// Flattens ONE pattern into an absolute-frame-timed event list per channel:
// {audv, audc, audf, frames}, including explicit {0,0,0,frames} rest/gap
// events so playback timing stays correct across silent stretches too.
// Mirrors utils/music-playback.js's  schedulePattern (identical
// tempo/step-to-seconds math) so ROM playback matches what the Music tab's
// browser preview plays, just quantized to whole NTSC frames instead of
// continuous AudioContext seconds. Applies the Options tab's "Dim SFX
// volume" setting to every note's  AUDV, the same way soundfx_play does
// for one-shot sound effects (see soundfx.js) - so turning that on/off
// affects music playback consistently with everything else on the channel.
//
// Scoped to a single pattern (rather than a song's whole sequence, an
// earlier version of this) so resolveProjectMusic can encode each DISTINCT
// pattern's data exactly once, no matter how many times - or from how many
// different sequence positions - it's actually played (see its  comment).
// A pattern's  encoded data is therefore always the same regardless of
// where in a sequence it's referenced, which is exactly what makes reusing
// it safe.
// lane: the lane of the clip the pattern plays from (the channel of its rows set to "Any (lane)").
// whole: the events as they are, not cut to the length a duration byte holds (the Atari 7800's player, generators/b7800/sound.js, plays
// each note's envelope over the whole note); the first event of each note then has noteStart set.
export const flattenPatternEvents = (song, pattern, channels, soundEffects, config = {}, notePlayedIndexById = new Map(),
    channelHasEnvelopeOverride = null, lane = 0, whole = false) => {
  const perChannel = {};
  channels.forEach((channel) => {
    perChannel[channel] = [];
  });

  // A muted (or, with something else soloed, effectively-muted) track is
  // treated exactly like it was never placed at all - its  notes never
  // enter perChannel, the same as if the user had deleted them - so the
  // compiled ROM matches whatever the Music tab's  preview already
  // plays, instead of always baking in every track regardless of its
  // mute/solo state (see isMusicTrackMuted's  comment in
  // hooks/project.js, the single shared formula MusicEditor.vue's
  // preview also uses). A one-shot, non-reactive read - correct as of
  // whenever this specific build was triggered, same as every other
  // Options-tab/app-preference read this function already does (see
  // useDimSoundFxStorage below).
  const mutedTrackIds = loadMutedMusicTrackIds();
  const soloedTrackIds = loadSoloedMusicTrackIds();

  // Merges into the previous event when it holds the exact same register
  // values, envelope flag, arpeggio speed/interval/range, AND
  // notePlayedIndex (e.g. two adjacent rests) - same audio, fewer bytes.
  // Never merges two AUDIBLE events (audv > 0) together, even when every
  // field matches exactly - each placed note is its  distinct attack the
  // user put on the piano roll, not a continuation of whatever happened to
  // precede it. Merging two adjacent same-pitch notes from the SAME
  // instrument used to collapse them into a single held note: harmless for
  // raw TIA audio (no discontinuity either way without an envelope), but it
  // silently dropped one of the two notes' "note played" watch firings
  // (see resolveNotePlayedInstruments) and any timing a project's  logic
  // derives from note boundaries - reported directly as "notes next to each
  // other, on the same pitch, blending into a single note". Merging rests
  // into each other (or into a following identical rest) is still safe and
  // desired - a rest never fires a note-played watch and has no boundary
  // for anything to observe.
  // Left un-chunked here on purpose: chunking to the per-channel
  // frame-per-byte limit only happens once, in a final pass below (see the
  // final chunking pass), so a long merged run always splits into the
  // fewest possible events instead of inheriting whatever chunk boundaries
  // its original pieces happened to have.
  const pushEvent = (channel, audv, audc, audf, frames, envelope = false, arpeggioSpeed = 0, arpeggioInterval = 0,
      arpeggioRange = 0, notePlayedIndex = 0, envelopeAttack = 0, envelopeDecay = 0, envelopeDecayEnd = 0,
      envelopeRelease = 0, envelopeSustainLength = 0, envelopeReleaseStart = 0, instrumentNp = 0, instrumentAudv = 0, hitPitch = 255,
      envelopeAttackEnd = 100, speech = null, speechFrames = 0) => {
    if (frames <= 0) return;
    const events = perChannel[channel];
    const prev = events[events.length - 1];
    if (prev && !(prev.audv > 0 && Number(audv) > 0) &&
      prev.audv === audv && prev.audc === audc && prev.audf === audf && prev.envelope === envelope &&
      prev.arpeggioSpeed === arpeggioSpeed && prev.arpeggioInterval === arpeggioInterval &&
      prev.arpeggioRange === arpeggioRange && prev.notePlayedIndex === notePlayedIndex &&
      prev.envelopeAttack === envelopeAttack && prev.envelopeDecay === envelopeDecay &&
      prev.envelopeDecayEnd === envelopeDecayEnd && prev.envelopeRelease === envelopeRelease &&
      prev.envelopeSustainLength === envelopeSustainLength && prev.envelopeReleaseStart === envelopeReleaseStart &&
      prev.instrumentNp === instrumentNp && prev.instrumentAudv === instrumentAudv &&
      prev.hitPitch === hitPitch && prev.envelopeAttackEnd === envelopeAttackEnd && speech === null && prev.speech === null) {
      prev.frames += frames;
    } else {
      events.push({audv, audc, audf, frames, envelope, arpeggioSpeed, arpeggioInterval, arpeggioRange,
        notePlayedIndex, envelopeAttack, envelopeDecay, envelopeDecayEnd, envelopeRelease, envelopeSustainLength,
        envelopeReleaseStart, instrumentNp, instrumentAudv, hitPitch, envelopeAttackEnd, speech, speechFrames});
    }
  };

  // A note whose instrument has a frequency sweep, a frequency envelope or a staircase volume has a pitch or volume that changes every
  // few frames, which the note events (one pitch and one volume each) cannot say: it is written out as a run of events, one for each stretch of frames with the
  // same pitch and volume (the volume envelope and the arpeggio too, since they are part of the same table). The same for a note of the
  // DPC+ chip, where the pitch is an entry of the chip's frequency table.
  const bakedFrames = (note, totalFrames) => {
    const table = soundPitchValues({...note.bakeSound, audf: note.bakePlan ? note.tiaAudf : note.audf, duration: totalFrames}, note.bakePlan,
        {arpeggioFrames: note.arpeggioSpeed, startHz: note.bakeStartHz}) || [];
    // A staircase volume is the volume of each frame already.
    const staircase = buildVolumeStaircase({...note.bakeSound, audv: note.audv, duration: totalFrames}, {loopSustain: true});
    let curve = null;
    if (staircase) {
      curve = Array.from({length: totalFrames}, (_, i) => staircase[Math.min(i, staircase.length - 1)]);
    } else if (note.envelope) {
      curve = buildEnvelopeCurve({
        attack: note.envelopeAttack, decay: note.envelopeDecay, decayEndPercent: note.envelopeDecayEnd,
        attackEndPercent: note.envelopeAttackEnd,
        sustainLength: note.envelopeSustainLength, releaseStartPercent: note.envelopeReleaseStart,
        release: note.envelopeRelease, peakVolume: note.audv, totalFrames, loopSustain: true,
      });
    }
    return Array.from({length: totalFrames}, (_, i) => ({
      audf: table.length ? table[Math.min(i, table.length - 1)] : note.audf,
      audv: curve ? curve[i] : note.audv,
    }));
  };
  // Pushes the events of one note (or of frames offset to offset + frames of it, when another note cut it short and it carries on).
  const pushNote = (channel, note, frames, offset = 0, totalFrames = frames) => {
    const first = perChannel[channel].length;
    pushNoteEvents(channel, note, frames, offset, totalFrames);
    if (offset === 0 && perChannel[channel].length > first) perChannel[channel][first].noteStart = true;
  };
  const pushNoteEvents = (channel, note, frames, offset, totalFrames) => {
    if (!note.bakeSound) {
      pushEvent(channel, note.audv, note.audc, note.audf, frames, note.envelope, note.arpeggioSpeed,
          note.arpeggioInterval, note.arpeggioRange, note.notePlayedIndex, note.envelopeAttack, note.envelopeDecay,
          note.envelopeDecayEnd, note.envelopeRelease, note.envelopeSustainLength, note.envelopeReleaseStart,
          note.instrumentNp, note.instrumentAudv, note.hitPitch, note.envelopeAttackEnd, note.speech, frames);
      return;
    }
    const perFrame = bakedFrames(note, totalFrames).slice(offset, offset + frames);
    let notePlayedIndex = offset === 0 ? note.notePlayedIndex : 0;
    for (let i = 0; i < perFrame.length;) {
      let end = i + 1;
      while (end < perFrame.length && perFrame[end].audv === perFrame[i].audv && perFrame[end].audf === perFrame[i].audf) end++;
      pushEvent(channel, perFrame[i].audv, note.audc, perFrame[i].audf, end - i, false, 0, 0, 0, notePlayedIndex,
          0, 0, 0, 0, 0, 0, note.instrumentNp, note.instrumentAudv, 255);
      notePlayedIndex = 0;
      i = end;
    }
  };

  const tempo = effectiveTempo(song, pattern);
  // Two steps per beat, LENGTH_UNITS_PER_STEP fine units per step - same
  // math as music-playback.js's stepSeconds/unitSeconds, converted to
  // frames instead of seconds.
  const framesPerUnit = (30 / tempo) / LENGTH_UNITS_PER_STEP * framesPerSecond();
  const stepCount = pattern.stepCount || DEFAULT_PATTERN_STEPS;
  const patternTotalFrames = Math.round(stepCount * LENGTH_UNITS_PER_STEP * framesPerUnit);

  // Merge every track's notes that share a channel into one time-sorted
  // list - safe because the piano roll already blocks same-channel tracks
  // from overlapping in time (see MusicEditor.vue's
  // trackNoteOverlappingUnits).
  const notesByChannel = {};
  channels.forEach((channel) => {
    notesByChannel[channel] = [];
  });
  (pattern.tracks || []).forEach((track) => {
    const channel = trackChannel(track, lane);
    if (!notesByChannel[channel]) return;
    if (isMusicTrackMuted(mutedTrackIds, soloedTrackIds, song, pattern, track)) return;
    const baseSound = soundEffects.find(({id}) => `${id}` === `${track.soundEffectId}`);
    if (!baseSound) return;
    // Under DPC+ only the chip's channels are played by the chip (channel 1 stays on the TIA), and the notes on one use the settings the chip
    // has of the instrument: an instrument only played on one of them has nothing of the other in the ROM (see utils/chip-settings.js).
    const chipPlan = dpcPlusPlan && dpcPlusPlan.isChannel(channel) ? dpcPlusPlan : null;
    const soundEffect = settingsForChannel(baseSound, !!chipPlan);
    // arpeggioDivision is tempo-relative (e.g. 8 = "flip every 1/8 step" -
    // see blocks/soundfx.js), converted here into this note's  actual
    // frame count using the framesPerUnit already computed above for this
    // pattern - so the flip rate follows whichever tempo (song or pattern)
    // is actually in effect where this note plays, instead of a fixed
    // frame count. Clamped to what the duration byte's nibble can hold.
    // (A note of an AtariVox instrument is silent for the console: it only sets the watch of its instrument, if the AtariVox is on.)
    const isAvox = !!soundEffect.isAtariVox;
    // (A note of a voice instrument sets the watch too, and the program says its words: see speech.js. Its key is the voice, the pitch and the text.)
    const isVoice = isVoiceInstrument(soundEffect);
    const arpeggioSpeed = soundEffect.arpeggio && !isAvox ? Math.max(1, Math.min(MAX_ARPEGGIO_SPEED_FRAMES,
        Math.round((framesPerUnit * LENGTH_UNITS_PER_STEP) /
          (Number(soundEffect.arpeggioDivision) || DEFAULT_ARPEGGIO_DIVISION)))) : 0;
    const arpeggioInterval = soundEffect.arpeggio && !isAvox ? Number(soundEffect.arpeggioInterval) || 0 : 0;
    const arpeggioRange = soundEffect.arpeggio && !isAvox ? Number(soundEffect.arpeggioRange) || 0 : 0;
    // Whether a note plays as a real chosen pitch or the instrument's
    // fixed hit-audf is decided from the instrument's CURRENT Sound type
    // (audc), not from whatever was true when the note was placed
    // (note.midi) - notes never store sound-type-dependent data of their
    // , they always follow the instrument's live settings, even if
    // those change after the note was placed.
    // Under DPC+ only channel 0 is played by the chip; channel 1 stays on the TIA, with the sound's Standard type.
    const isTunable = soundHasTunableNotes(soundEffect, !chipPlan);
    // 0 (the "no watched instrument" sentinel - see
    // resolveNotePlayedInstruments) for an instrument nothing actually
    // watches; same value every note on this track packs into its  AUDV
    // byte's spare nibble either way, computed once per track since it
    // depends only on the instrument, never on the individual note.
    const notePlayedIndex = notePlayedIndexById.get(`${soundEffect.id}`) || 0;
    (track.notes || []).forEach((note) => {
      // A hit plays at the pitch of the sound itself.
      // A note on a raw frequency row (a sound type with no in-tune notes) plays that frequency; not on the DPC+ chip.
      // On the DPC+ chip it is the pitch the TIA has for that frequency number with the instrument's sound type.
      const rawFrequency = rawFrequencyOf(note.midi);
      const audf = isAvox ? 0 : rawFrequency !== null ? (chipPlan ? chipPlan.pitchIdForTia(soundEffect.audc, rawFrequency) : rawFrequency) :
        !isTunable || note.midi === 'hit' ?
          (chipPlan ? chipPlan.pitchIdForSound(soundEffect) : soundEffect.audf) : noteAudf(note, soundEffect, !chipPlan);
      // (A note of the chip on a piano key is that key's place in the frequency table.)
      if (chipPlan && !isAvox && rawFrequency === null && isTunable && note.midi !== 'hit') chipPlan.useKey(audf);
      // Per-note override (see the Music tab's  piano-roll volume row),
      // falling back to the instrument's  preset - same DIM-scaling as
      // before, just applied to whichever value is actually in effect for
      // THIS note (an earlier version of this computed audv once per
      // TRACK, applying the exact same value to every note on it).
      // App-wide preference (see useDimSoundFxStorage's  comment in
      // hooks/project.js), not part of this project's  saved
      // configuration.
      const audv = isAvox ? 0 : noteAudv(note, soundEffect);
      notesByChannel[channel].push({
        startUnits: note.step,
        lengthUnits: note.length,
        audv,
        audc: isAvox ? 0 : chipPlan ? chipPlan.waveIdForSound(soundEffect) : soundEffect.audc,
        audf,
        envelope: !!soundEffect.envelope && !soundEffect.staircase && !isAvox,
        envelopeAttack: soundEffect.envelopeAttack,
        envelopeDecay: soundEffect.envelopeDecay,
        envelopeAttackEnd: soundEffect.envelopeAttackEnd,
        envelopeDecayEnd: soundEffect.envelopeDecayEnd,
        envelopeReleaseStart: soundEffect.envelopeReleaseStart,
        envelopeSustainLength: soundEffect.envelopeSustainLength,
        envelopeRelease: soundEffect.envelopeRelease,
        arpeggioSpeed,
        arpeggioInterval,
        arpeggioRange,
        notePlayedIndex,
        // The watch index of the instrument, which stays the same for every event of the note (notePlayedIndex above is only for the
        // event the note starts with when the note is written as several).
        instrumentNp: notePlayedIndex,
        // The volume of the instrument (the volume of the note is audv, which can be set for the note on the Music tab).
        instrumentAudv: Number(soundEffect.audv) || 0,
        // The pitch of a hit (a note that plays at the pitch of its instrument, which is stored once in the instrument tables); 255 for a
        // note with its pitch stored. The pitch of the TIA is up to 31, the pitch number of the chip up to 254.
        hitPitch: !isAvox && rawFrequency === null && (!isTunable || note.midi === 'hit') && Number(audf) >= 0 &&
          Number(audf) <= (chipPlan ? 254 : 31) ? Number(audf) : 255,
        // The instrument, for a note whose pitch changes while it plays (see bakedFrames).
        bakeSound: !isAvox && (soundEffect.sweep || soundEffect.pitchEnvelope || (soundEffect.envelope && soundEffect.staircase)) ? soundEffect : null,
        // For a note of the DPC+ chip: its plan, and the frequency of the piano key the note is on (a hit plays at the sound's frequency).
        bakePlan: chipPlan,
        bakeStartHz: chipPlan && rawFrequency !== null ? chipPlan.tiaFrequency(soundEffect.audc, rawFrequency) :
          chipPlan && isTunable && note.midi !== 'hit' ? frequencyForMidi(note.midi) : null,
        // The frequency number the sound's pitch starts from, for a sweep that follows the Standard pitches (see dpcFollowsStandardPitch).
        tiaAudf: rawFrequency !== null ? rawFrequency : soundEffect.audf,
        // Only meaningful for a note that actually ends up overlapping
        // another one (see the overlap-resolution pass below) - canPlaceNoteAt
        // in MusicEditor.vue lets any instrument, tunable or noise, land on
        // top of another track's note sharing the same channel, so this is
        // harmless dead weight only on a note that never overlaps anything.
        priority: Number(soundEffect.priority) || DEFAULT_NOISE_PRIORITY,
        speech: isVoice ? (String(note.text || '').trim() ? JSON.stringify([Number(soundEffect.avoxVoice), note.midi, String(note.text).trim()]) : '') : null,
      });
    });
  });

  channels.forEach((channel) => {
    const notes = notesByChannel[channel].slice().sort((a, b) => a.startUnits - b.startUnits);
    let cursorFrames = 0;
    // The audible note (if any) still sounding past cursorFrames -
    // {event, note, startFrames, endFrames}, null once nothing is open.
    // Only ever read by the overlap branch just below - the piano roll (see
    // canPlaceNoteAt in MusicEditor.vue) lets any instrument, tunable or
    // noise, land inside another track's already-placed note on the same
    // channel, so this branch can be reached by either kind.
    let openNote = null;

    notes.forEach((note) => {
      const startFrames = Math.round(note.startUnits * framesPerUnit);
      const lengthFrames = Math.max(1, Math.round(note.lengthUnits * framesPerUnit));
      const overlapsOpenNote = openNote && startFrames < openNote.endFrames;
      // Lower Priority (see the Sound tab's  field, only shown for a
      // noise instrument) than whatever's already sounding - dropped
      // entirely, openNote keeps playing straight through uninterrupted.
      // Equal priority still falls through to the "wins" branch below,
      // same plain "whichever note starts later wins" rule this had before
      // Priority existed - only a genuinely LOWER priority changes the
      // outcome.
      if (overlapsOpenNote && note.priority < openNote.note.priority) {
        return;
      }

      // Fire-and-forget channel steal, same technique a real tracker's
      // auto hi-hat uses (see canPlaceNoteAt's  comment): the still-
      // sounding background note is cut short right where this noise hit
      // starts, the noise hit plays as its  ordinary event, and (only if
      // the background note had time left over) a third event resumes it
      // for whatever's left of its  original duration - three plain
      // consecutive events on this channel's one linear timeline, no dev
      // var or runtime resume check needed at all.
      // A note whose pitch changes is a run of events, so it is cut by taking them out and writing the part before the new note, the new
      // note, and the part after it again from the note's frames.
      if (overlapsOpenNote && openNote.note.bakeSound) {
        const bg = openNote.note;
        perChannel[channel].splice(openNote.eventIndex, openNote.eventCount);
        if (startFrames > openNote.startFrames) {
          pushNote(channel, bg, startFrames - openNote.startFrames, openNote.startFrames - openNote.noteStart, openNote.noteFrames);
        }
        pushNote(channel, note, lengthFrames);
        const tailFrames = openNote.endFrames - (startFrames + lengthFrames);
        if (tailFrames > 0) {
          const eventIndex = perChannel[channel].length;
          pushNote(channel, bg, tailFrames, startFrames + lengthFrames - openNote.noteStart, openNote.noteFrames);
          openNote = {
            ...openNote, event: perChannel[channel][perChannel[channel].length - 1], startFrames: startFrames + lengthFrames,
            eventIndex, eventCount: perChannel[channel].length - eventIndex,
          };
        } else {
          cursorFrames = Math.max(cursorFrames, startFrames + lengthFrames);
          openNote = null;
        }
        return;
      }

      if (overlapsOpenNote) {
        const hasTail = openNote.endFrames > startFrames + lengthFrames;
        openNote.event.frames = startFrames - openNote.startFrames;
        if (openNote.event.frames <= 0) {
          // Cut down to nothing (the noise hit landed exactly by itself
          // start) - it never actually sounded, so drop it rather than
          // spend bytes on a zero-length record.
          perChannel[channel].splice(perChannel[channel].indexOf(openNote.event), 1);
        } else if (hasTail) {
          // Only the chronologically LAST piece of a split note keeps the
          // envelope - same rule the long-note chunking pass below already
          // follows (an envelope fires once, right before the note actually
          // ends, never at an arbitrary cut point) - the head is never the
          // last piece once a tail follows.
          openNote.event.envelope = false;
        }
        pushNote(channel, note, lengthFrames);
        if (hasTail) {
          const bg = openNote.note;
          pushNote(channel, bg, openNote.endFrames - (startFrames + lengthFrames), 0, openNote.endFrames - (startFrames + lengthFrames));
          openNote = {
            event: perChannel[channel][perChannel[channel].length - 1], note: bg,
            startFrames: startFrames + lengthFrames, endFrames: openNote.endFrames,
          };
        } else {
          cursorFrames = Math.max(cursorFrames, startFrames + lengthFrames);
          openNote = null;
        }
        return;
      }

      if (startFrames > cursorFrames) {
        pushEvent(channel, 0, 0, 0, startFrames - cursorFrames);
      }
      // The envelope's  numeric shape (attack/decay/sustain/release)
      // travels through as plain compile-time fields here - never written
      // to the byte stream directly (see eventsToPages'  comment on why
      // a 4th envelopeConfigIndex byte was tried and reverted), only used
      // there to register this shape (scoped to this event's  length and
      // peak volume) into the shared envelope-config pool and emit an
      // ENVELOPE_CHANGE_SENTINEL marker when it actually changes.
      const eventIndex = perChannel[channel].length;
      pushNote(channel, note, lengthFrames);
      cursorFrames = startFrames + lengthFrames;
      openNote = note.audv > 0 ?
        {
          event: perChannel[channel][perChannel[channel].length - 1], note, startFrames, endFrames: cursorFrames,
          // Where the note starts, how long it is, and which events of the channel are its (a note whose pitch changes is several).
          noteStart: startFrames, noteFrames: lengthFrames, eventIndex, eventCount: perChannel[channel].length - eventIndex,
        } :
        null;
    });

    // Fill any remaining silence to the end of THIS pattern, even a channel
    // with no notes in it at all - every pattern a channel is silent in
    // still needs its (all-rest) data, so every channel's data for a
    // given sequence position always spans the exact same number of frames,
    // keeping every channel in lockstep at each pattern boundary regardless
    // of which channels actually have notes in which patterns.
    if (patternTotalFrames > cursorFrames) {
      pushEvent(channel, 0, 0, 0, patternTotalFrames - cursorFrames);
      cursorFrames = patternTotalFrames;
    }
  });

  if (whole) return perChannel;
  // A duration byte holds up to MAX_EVENT_FRAMES: expand each (now fully merged) event longer than that into consecutive events of
  // that length, done as this one final pass so a long merged run gets the fewest possible chunks. Only the LAST chunk of a note that got
  // split keeps the envelope flag - a long held note split into several chunks should only apply its envelope once, right before it
  // actually ends, not at every chunk boundary. Arpeggio speed/interval/range, unlike envelope, carry through every chunk unchanged -
  // they describe the whole note, not just its tail.
  const chunked = {};
  Object.entries(perChannel).forEach(([channel, events]) => {
    chunked[channel] = [];
    const playedEvents = dpcPlusPlan && dpcPlusPlan.isChannel(channel) ?
      events.flatMap((event) => (event.arpeggioSpeed > 0 && event.audv > 0 ? arpeggioToEvents(event) : [event])) : events;
    playedEvents.forEach(({audv, audc, audf, frames, envelope, arpeggioSpeed, arpeggioInterval, arpeggioRange,
      notePlayedIndex, instrumentNp, instrumentAudv, hitPitch, envelopeAttack, envelopeDecay, envelopeDecayEnd, envelopeRelease, envelopeSustainLength,
      envelopeReleaseStart, envelopeAttackEnd, speech}) => {
      const maxFrames = MAX_EVENT_FRAMES;
      let remaining = frames;
      // (The words of a note of a voice are said once, at the first chunk of a long note that is several events; the watch fires for each of them.)
      let firstChunk = true;
      while (remaining > 0) {
        const chunkFrames = Math.min(remaining, maxFrames);
        remaining -= chunkFrames;
        // notePlayedIndex carries through every chunk unchanged, same as
        // arpeggio's  fields - a "note played" watch on an instrument
        // whose note is long enough to split into several chunks (past
        // MAX_EVENT_FRAMES) fires
        // once per CHUNK, not once for the whole held note, since each chunk
        // is its  independently-fetched event at runtime with no concept
        // of "this is a continuation" - an accepted rare-case quirk rather
        // than spending another bit tracking it.
        const isFinalChunk = remaining === 0;
        const thisFirstChunk = firstChunk;
        firstChunk = false;
        chunked[channel].push({
          audv, audc, audf, frames: chunkFrames, envelope: envelope && isFinalChunk,
          arpeggioSpeed, arpeggioInterval, arpeggioRange, notePlayedIndex, instrumentNp, instrumentAudv, hitPitch,
          speech: speech === null || speech === undefined ? null : (thisFirstChunk ? speech : ''),
          // (the length of the whole note, on the first chunk: the program stops the voice when it ends)
          speechFrames: thisFirstChunk ? frames : 0,
          envelopeAttack: isFinalChunk ? envelopeAttack : 0,
          envelopeDecay: isFinalChunk ? envelopeDecay : 0,
          envelopeDecayEnd: isFinalChunk ? envelopeDecayEnd : 0,
          envelopeRelease: isFinalChunk ? envelopeRelease : 0,
          envelopeSustainLength: isFinalChunk ? envelopeSustainLength : 0,
          envelopeReleaseStart: isFinalChunk ? envelopeReleaseStart : 0,
          envelopeAttackEnd: isFinalChunk ? envelopeAttackEnd : 100,
        });
      }
    });
  });
  return chunked;
};

// True if any note played on this channel has its Envelope enabled on its
// Sound tab preset - only such a channel needs the envelope bit/dev vars/
// per-frame check at all (see resolveProjectMusic/generateMusicChecks).
export const musicChannelHasEnvelope = (events) => events.some((event) => event.envelope);

// True if any note played on this channel has Arpeggio enabled on its Sound
// tab preset - only such a channel needs the arpeggio nibble/bits/dev
// vars/per-frame check at all (see resolveProjectMusic/generateMusicChecks).
export const musicChannelHasArpeggio = (events) => events.some((event) => event.arpeggioSpeed > 0);

// What an instrument gives to each of its notes, one line of the instrument tables for each distinct set (see getInstrumentIndex in
// resolveProjectMusic): the sound type and the arpeggio speed (byte), the volume, the "note played" watch index (shifted up a nibble, as
// the watch checks compare it), the arpeggio speed with its range (as the arpeggio byte of the channel holds them) and its interval
// (shifted, as it is combined with the pitch). The volume is the volume of the instrument: a note with another volume has a marker for it.
const instrumentSetOf = (event) => {
  const arpeggioSpeed = Number(event.arpeggioSpeed) || 0;
  return {
    byte: Number(event.audc) | (arpeggioSpeed << 4),
    volume: Number(event.instrumentAudv) & 15,
    watch: (Number(event.instrumentNp) || 0) << 4,
    speedRange: arpeggioSpeed | (Math.min(Number(event.arpeggioRange) || 0, ARPEGGIO_PHASE_SEQUENCES.length - 1) << 4),
    interval: (Number(event.arpeggioInterval) || 0) << 5,
    // The pitch of the hits of the instrument (255 when its notes have their pitch stored).
    fixed: Number(event.hitPitch) <= 254 ? Number(event.hitPitch) : 255,
  };
};
const instrumentSetKey = (set) => `${set.byte},${set.volume},${set.watch},${set.speedRange},${set.interval},${set.fixed}`;
// Whether a note of a TIA channel is a hit written in the short form (see SHORT_FORM_FLAG).
const isHitEvent = (event) => !isRestEvent(event) && Number(event.hitPitch) <= 254;
// A rest has no volume and no watched note (it keeps its pitch, which a silent note of a sound that changes its pitch has).
const isRestEvent = (event) => !(Number(event.audv) > 0) && !(Number(event.notePlayedIndex) > 0);
// How a note says its volume is not the one of its instrument: 0 it is, 1 in its duration byte, 2 with a marker before it (see
// VOLUME_MARKER_BASE).
const volumeModeOf = (event, chip) => {
  const volume = Number(event.audv) & 15;
  if (isRestEvent(event) || volume === (Number(event.instrumentAudv) & 15)) return 0;
  if (chip) return 2;
  return Number(event.frames) <= PACKED_DURATION_LIMIT && volume !== UNPACKABLE_VOLUME && !isHitEvent(event) ? 1 : 2;
};
// Whether the channel is played by the chip of DPC+, where a pitch is a number up to 88 instead of the 5 bits of an AUDF.
const isChipChannel = (channel) => !!(dpcPlusPlan && dpcPlusPlan.isChannel(Number(channel)));

// Converts one channel's event list into the raw byte pages for its data tables. An event is a note or a rest of 1 to 3 bytes (see
// SHORT_FORM_FLAG and noteBytes: a rest or a hit is 1 byte when it lasts 31 frames or less, a note with its pitch stored is 2). Everything
// else a note has comes from its instrument, a line of the instrument tables that a 2-byte INSTRUMENT_CHANGE_SENTINEL marker picks whenever
// the instrument of the notes changes (the sound type, volume, arpeggio, "note played" watch and hit pitch of the instrument, see
// instrumentSetOf). A note with another volume than its instrument has a 1-byte marker before it or the volume in its bytes (see
// VOLUME_MARKER_BASE).
//
// Every pattern's first note is preceded by a marker (lastInstrumentKey starts null on every call, never carried in from a caller): a
// pattern can be reached from many points of a song's sequence (see resolveProjectMusic's sequenceStartPage), so nothing here may
// assume which instrument the pattern played before it left.
//
// The envelope of a note depends on its length and its volume, so it has its marker too, whenever the shape changes (see
// ENVELOPE_CHANGE_SENTINEL). The 3 flags in the byte of a note: rest (volume 0, nothing to watch), and the watch flag (this note starts
// a note of an instrument the project watches with "When note played").
//
// A single "data" table can only hold MAX_DATA_TABLE_VALUES bytes, so events (and markers) are split across multiple pages/tables as
// needed - never splitting an item's bytes across a page boundary, since the reader always reads one whole item at a time. Every
// page but the last is terminated by PAGE_BREAK_SENTINEL alone (advance to the next page and keep reading); the last page is
// terminated by LOOP_SENTINEL alone - neither is padded out to a full record, the reader checks for them before trying to read the
// rest of an item (see generateMusicChecks below).
// The bytes of a note or a rest (see SHORT_FORM_FLAG), without its markers.
const noteBytes = (item, chip) => {
  const {audf, audv, frames, notePlayedIndex} = item.event;
  const watched = Number(notePlayedIndex) > 0;
  if (chip) {
    if (item.rest) return [0, frames];
    if (!item.hit && Number(audf) >= VOLUME_MARKER_BASE) throw new Error('The music uses a pitch number of the DPC+ chip above 223.');
    return item.hit ? [frames] : [Number(audf), frames];
  }
  if (item.rest || item.hit) {
    const flags = SHORT_FORM_FLAG | (item.rest ? REST_FLAG : 0) | (watched ? WATCH_FLAG : 0);
    return frames <= SHORT_FORM_FRAMES ? [flags | frames] : [flags, frames];
  }
  const packed = item.volumeMode === 1;
  return [(Number(audf) & 31) | (packed ? TUNED_PACKED_FLAG : 0) | (watched ? WATCH_FLAG : 0),
    packed ? ((Number(audv) & 15) << 4) | frames : frames];
};

const eventsToPages = (events, getInstrumentIndex, chip) => {
  const MARKER_SIZE = 2;

  const items = [];
  let lastInstrumentKey = null;
  // NO_ENVELOPE_SENTINEL (never a real config index) as the initial value guarantees this pattern's FIRST event always gets an
  // explicit envelope marker, same reasoning as lastInstrumentKey's null start. Tracked for EVERY event, rests included: a stale
  // envelopeConfig/envelopeStage{channel} left pointing at a previous note's config would otherwise keep being read by the per-frame
  // check (generateEnvelopeChecks in soundfx.js) all through a following rest or non-enveloped note, spuriously writing to AUDV.
  let lastEnvelopeSelector = NO_ENVELOPE_SENTINEL;
  events.forEach((event) => {
    const {audv, frames, envelope, envelopeAttack, envelopeDecay, envelopeDecayEnd, envelopeRelease, envelopeSustainLength,
      envelopeReleaseStart, envelopeAttackEnd} = event;
    const rest = isRestEvent(event);
    let volumeMode = 0;
    let noWatch = false;
    if (!rest) {
      const set = instrumentSetOf(event);
      const key = instrumentSetKey(set);
      if (key !== lastInstrumentKey) {
        items.push({marker: true, instrument: true, index: getInstrumentIndex(set)});
        lastInstrumentKey = key;
      }
      volumeMode = volumeModeOf(event, chip);
      noWatch = chip && Number(event.notePlayedIndex) === 0 && set.watch !== 0;
    }
    // The RAW envelopeAttack/Decay/SustainLength/Release values (registerEnvelopeConfig does its clamping internally - see its comment
    // in generators/bbasic/soundfx.js), with loopSustain explicitly on: a note placed in the piano roll longer than its instrument's
    // envelope loops the Decay End -> Release Start ramp to fill the gap instead of falling silent (see utils/envelope.js's comment on
    // clampEnvelopeStages for why this is Music-only, not shared with Sound Effects).
    const envelopeSelector = envelope ? registerEnvelopeConfig({
      attack: envelopeAttack, decay: envelopeDecay, sustainLength: envelopeSustainLength,
      release: envelopeRelease, decayEndPercent: envelopeDecayEnd, releaseStartPercent: envelopeReleaseStart,
      peakVolume: Number(audv), totalFrames: frames, loopSustain: true, attackEndPercent: envelopeAttackEnd,
    }) : NO_ENVELOPE_SENTINEL;
    if (envelopeSelector !== lastEnvelopeSelector) {
      if (envelopeSelector >= VOLUME_MARKER_BASE && envelopeSelector < NO_ENVELOPE_SENTINEL) {
        throw new Error('The music uses more than 223 different envelope shapes: use fewer volumes on the instruments with an envelope.');
      }
      items.push({marker: true, instrument: false, index: envelopeSelector});
      lastEnvelopeSelector = envelopeSelector;
    }
    items.push({marker: false, event, rest, volumeMode, noWatch, hit: isHitEvent(event)});
  });

  const pages = [];
  let current = [];
  let currentSize = 0;
  items.forEach((item) => {
    // A volume marker and the note it is for are one item: a page can end between markers, but not between this and its note.
    const size = item.marker ? MARKER_SIZE : noteBytes(item, chip).length + (item.volumeMode === 2 ? 1 : 0) + (item.noWatch ? 1 : 0);
    // +size for the item about to be added, +1 reserved for this page's terminator byte.
    if (currentSize + size + 1 > MAX_DATA_TABLE_VALUES) {
      pages.push(current);
      current = [];
      currentSize = 0;
    }
    current.push(item);
    currentSize += size;
  });
  pages.push(current);

  return pages.map((pageItems, pageIndex) => {
    const bytes = [];
    pageItems.forEach((item) => {
      if (item.marker) {
        bytes.push(item.instrument ? INSTRUMENT_CHANGE_SENTINEL : ENVELOPE_CHANGE_SENTINEL, item.index);
        return;
      }
      if (item.noWatch) bytes.push(NOWATCH_MARKER);
      if (item.volumeMode === 2) bytes.push(VOLUME_MARKER_BASE + (Number(item.event.audv) & 15));
      bytes.push(...noteBytes(item, chip));
    });
    bytes.push(pageIndex === pages.length - 1 ? LOOP_SENTINEL : PAGE_BREAK_SENTINEL);
    return bytes;
  });
};

// A song's clips as the build plays them (allClips: songClips of the song): each with its pattern, the key of its unit (see songUnits), how
// many times the whole pattern plays (capped at MAX_SEQ_REPEAT_COUNT, 16: the runtime repeat counter is a nibble, see musicSeqRepeatVarName)
// and the key of the part a clip cut short plays after that.
export const songPlayedClips = (song, allClips) => allClips
    .map((clip, sourceIndex) => ({...clip, sourceIndex, count: Math.min(MAX_SEQ_REPEAT_COUNT, clip.count),
      pattern: (song.patterns || []).find(({id: pid}) => `${pid}` === `${clip.patternId}`)}))
    .filter(({pattern}) => pattern)
    .map((clip) => {
      const key = unitKeyOf(clip.pattern, clip.lane);
      const {whole, cutUnits} = clipParts(song, clip, clip.pattern);
      return {...clip, key, count: Math.min(MAX_SEQ_REPEAT_COUNT, whole), cutKey: cutUnits ? cutUnitKey(key, cutUnits) : null};
    });

// When each clip of a song plays and what each channel plays (the units of its clips, by key, and rests between them, by frames), from the
// frames each unit takes (unitFrames) and the channels where each has notes (unitNotes); clips from songPlayedClips, placed when the song has
// placed clips (not a song made before the playlist).
export const songChannelLists = (song, id, clips, placed, channels, unitFrames, unitNotes) => {
  // When each clip plays, in frames from the start of the song: a placed clip at its start (steps of the song's tempo), one of a song made
  // before the playlist right after the one before it (by the frames the patterns really take, so the song plays as it did).
  const stepFrames = (30 / (Number(song.tempo) || 120)) * framesPerSecond();
  let after = 0;
  const timeline = clips.map((clip, index) => {
    const start = placed ? Math.round(clip.start * stepFrames) : after;
    const frames = (unitFrames[clip.key] || 0) * clip.count + (clip.cutKey ? unitFrames[clip.cutKey] || 0 : 0);
    after = start + frames;
    return {clip, index, start, end: start + frames};
  });
  const songEnd = Math.max(0, ...timeline.map(({end}) => end));
  // Each channel's list: the clips that play on it in the order they start, with a rest for each gap and one to the end of the song (so every
  // channel ends with the song, and they stay in step when it loops). A clip plays on a channel where it has notes; on a channel where it has
  // none, a clip of a song made before the playlist plays its silence there too unless a clip that plays at the same time has notes (so such a
  // song, with no clip at the same time as another, has every clip on every channel and the same tables as before), while a placed clip's time
  // there is part of a rest (fewer entries). Two clips with notes on one channel at the same time cannot both play there.
  const hasNotes = (timed, channel) => [timed.clip.count ? timed.clip.key : null, timed.clip.cutKey].some((key) => key && unitNotes[key] &&
    unitNotes[key][channel]);
  const overlap = (a, b) => a.start < b.end && b.start < a.end;
  const inOrder = timeline.slice().sort((a, b) => a.start - b.start || a.clip.lane - b.clip.lane || a.index - b.index);
  const entries = {};
  channels.forEach((channel) => {
    const list = [];
    let cursor = 0;
    inOrder.forEach((timed) => {
      const notes = hasNotes(timed, channel);
      if (!notes && (placed || inOrder.some((other) => other !== timed && hasNotes(other, channel) && overlap(other, timed)))) return;
      if (timed.start < cursor) {
        if (!notes) return;
        throw new Error(`Two patterns of the song "${song.name || id}" play on channel ${channel} at the same time: ` +
          'move one of them, or set its instruments to another channel.');
      }
      if (timed.start > cursor) list.push({rest: timed.start - cursor});
      // (A clip cut short: its whole plays, then the cut one; the clip's events are told at the end of the last.)
      if (timed.clip.count) list.push({key: timed.clip.key, count: timed.clip.count, ...(timed.clip.cutKey ? {} : {clipIndex: timed.index})});
      if (timed.clip.cutKey) list.push({key: timed.clip.cutKey, count: 1, clipIndex: timed.index});
      cursor = timed.end;
    });
    if (songEnd > cursor) list.push({rest: songEnd - cursor});
    entries[channel] = list;
  });
  return {timeline, hasNotes, entries};
};

// A rest: silent events of at most MAX_EVENT_FRAMES each (a duration byte holds no more, see flattenPatternEvents), stored once for each
// length, as the units are.
const restEvent = (frames) => ({audv: 0, audc: 0, audf: 0, frames, envelope: false, arpeggioSpeed: 0, arpeggioInterval: 0, arpeggioRange: 0,
  notePlayedIndex: 0, envelopeAttack: 0, envelopeDecay: 0, envelopeDecayEnd: 0, envelopeRelease: 0, envelopeSustainLength: 0,
  envelopeReleaseStart: 0, instrumentNp: 0, instrumentAudv: 0, hitPitch: 255, envelopeAttackEnd: 100, speech: null, speechFrames: 0});
const musicRestEvents = (frames) => Array.from({length: Math.ceil(frames / MAX_EVENT_FRAMES)},
    (_, i) => restEvent(Math.min(MAX_EVENT_FRAMES, frames - i * MAX_EVENT_FRAMES)));

// The bytes of a song's note data, worked out from the song alone (the Music tab's sizes, see utils/graphic-bytes.js): each pattern it plays made
// into its channels' pages as a build does (see storeUnit in resolveProjectMusic), a pattern repeated or stored again under another name counted
// once, and the jump over each page (3 bytes). The instrument numbers are counted for this song alone, so with other songs a marker's number differs,
// not its size. Null when the song plays nothing or cannot be worked out.
export const songNoteDataBytesEstimate = (song) => {
  if (!song || !songClips(song).length) return null;
  const configurationStorage = useConfigurationStorage();
  const config = (configurationStorage && configurationStorage.value) || {};
  // (Which channels the DPC+ music chip plays, and how, changes the pages: the last build's plan, or before any build a plan made as the
  // build makes it from the songs (see collectChipChannels), put back after. The songs are read as stored: the defaults function writes to the
  // storage, which would run a computed that calls this again.)
  const lastPlan = dpcPlusPlan;
  try {
    const chipOn = config.kernel === 'dpcplus' && !config.pxe && config.enableDpcPlusAudio !== false && !config.muteAllAudio;
    if (!lastPlan && chipOn) {
      const chipChannels = collectChipChannels({getAllBlocks: () => []}, ((useSongsStorage() || {}).value || {}).songs || []);
      if (chipChannels.length) dpcPlusPlan = createDpcPlusAudioPlan(config, chipChannels, null);
    }
    return songNoteDataBytesWith(song, config);
  } catch (e) {
    return null;
  } finally {
    dpcPlusPlan = lastPlan;
  }
};
const songNoteDataBytesWith = (song, config) => {
  const soundEffects = processSoundEffectsStorageDefaults(useSoundEffectsStorage()).soundEffects;
  const channels = new Set(musicChannelsUsedBySong(song));
  const units = songUnits(song);
  const envelope = {};
  channels.forEach((channel) => {
    envelope[channel] = false;
  });
  units.forEach(({pattern, lane}) => Object.entries(flattenPatternEvents(song, pattern, channels, soundEffects, config, new Map(), null, lane))
      .forEach(([channel, events]) => {
        if (musicChannelHasEnvelope(events)) envelope[channel] = true;
      }));
  const sets = new Map();
  const indexOf = (set) => {
    const key = instrumentSetKey(set);
    if (!sets.has(key)) sets.set(key, sets.size);
    return sets.get(key);
  };
  const stored = {};
  let bytes = 0;
  const store = (channel, events) => {
    const pages = eventsToPages(events, indexOf, isChipChannel(channel)).map((page) => page.join());
    const list = stored[channel] || (stored[channel] = []);
    for (let start = 0; start + pages.length <= list.length; start++) {
      if (pages.every((page, i) => list[start + i] === page)) return;
    }
    list.push(...pages);
    bytes += pages.reduce((sum, page) => sum + page.split(',').length + 3, 0);
  };
  const unitFrames = {};
  const unitNotes = {};
  units.forEach(({key, pattern, lane}) => {
    unitFrames[key] = 0;
    unitNotes[key] = {};
    Object.entries(flattenPatternEvents(song, pattern, channels, soundEffects, config, new Map(), envelope, lane)).forEach(([channel, events]) => {
      unitFrames[key] = Math.max(unitFrames[key], events.reduce((sum, event) => sum + event.frames, 0));
      unitNotes[key][channel] = events.some((event) => !isRestEvent(event));
      store(channel, events);
    });
  });
  // (The rests between the clips on each channel, and to the end of the song, are pages too.)
  const placed = Array.isArray(song.clips) && song.clips.length > 0;
  const {entries} = songChannelLists(song, song.id, songPlayedClips(song, songClips(song)), placed, channels, unitFrames, unitNotes);
  channels.forEach((channel) => entries[channel].filter((entry) => entry.rest !== undefined)
      .forEach((entry) => store(channel, musicRestEvents(entry.rest))));
  return bytes;
};

// The bytes of each song's note data in a build, by its id: the pages the song stored (a page another song stored first is that one's), each
// with the jump over it (see generateMusicDataTables). Empty without music.
export const songNoteDataBytesOf = (music) => {
  const bytes = {};
  if (!music) return bytes;
  Object.entries(music.channelPages || {}).forEach(([channel, pages]) => pages.forEach((page, index) => {
    const songId = ((music.channelPageSongIds || {})[channel] || [])[index];
    if (songId === undefined || songId === null) return;
    bytes[songId] = (bytes[songId] || 0) + page.length + 3;
  }));
  return bytes;
};

// Finds every song the project actually needs compiled in for playback and
// builds one COMBINED set of per-channel data pages spanning all of them
// (see eventsToPages - a channel needing more than one data table's worth of
// bytes spans several). Returns null if nothing references a song at all.
//
// A "Play song" block (fixed dropdown) only pulls in the specific song(s) it
// references. "Play song by ID" (see blocks/music.js) takes a genuine
// runtime value instead - a variable or computed expression, not a dropdown
// - so there's no way to know at compile time which song any given run will
// actually pick; its mere presence anywhere in the project pulls in EVERY
// song from storage instead, so whatever ID it's given at runtime always has
// real data to find.
//
// Each DISTINCT pattern any included song's  sequence references is
// flattened and paged exactly once (see flattenPatternEvents), no matter how
// many times - or from how many different positions, in how many different
// songs'  sequences - it's actually played; repeats are handled purely by
// a lookup, not by storing the same bytes again (see each song's
// channelStartPage/sequenceStartPage below, and generateMusicChecks'
// loop-reset comment). A second song's  distinct patterns are simply MORE
// entries appended to the same per-channel table list a first song's already
// occupy - this is what lets the hot per-frame read dispatch
// (pagedReadLines/generateMusicChecks) stay completely unchanged regardless
// of how many songs are involved: it already reads "one of N tables picked
// by a page index," and N just grows. Throws a clear compile error if the
// combined data would need more than MAX_MUSIC_PAGES tables on any one
// channel (a sanity guard, not a real format limit).
export const resolveProjectMusic = (workspace, notePlayedIndexById = new Map()) => {
  // Same "no song configured" path a project with zero song references
  // already takes (see the empty songRefs.length check below) - every
  // dev-var reservation, per-frame check, and data table this drives is
  // already gated behind "is projectMusic non-null" throughout bbasic.js/
  // this file, so returning null here for the SAME reason (rather than
  // generating everything as normal and then silencing AUDV writes after
  // the fact) removes the whole music player's code and data from the
  // compiled ROM outright when muted, not just its audio output - AUDV is
  // real, unbuffered TIA hardware, so a "write, then immediately overwrite
  // with 0" approach still let the very start of every note briefly,
  // audibly reach the speaker first; never generating the write at all has
  // no such gap, and saves the ROM space besides.
  const configurationStorage = useConfigurationStorage();
  if (((configurationStorage && configurationStorage.value) || {}).muteAllAudio) return null;

  const usesSongById = workspace.getAllBlocks(false).some((block) => block.type === 'music_play_song' && isIdMode(block));
  // Same "no compile-time target, so every song has to be available at
  // runtime" reasoning as usesSongById above, for music_song_playing_by_
  // number's  dynamic SONG_ID - kept as its  flag (not folded into
  // usesSongById itself) since that one ALSO gates the actual "Play song by
  // ID" dispatch subroutine and its scratch arg var (see
  // registerMusicPlayResetSubroutine and musicPlayByIdArgVarName's
  // reservation below), neither of which this purely-read-only check needs -
  // widening usesSongById itself would reserve both for a project that only
  // ever uses this block, never actually plays a song by dynamic ID.
  const usesSongPlayingByNumber = workspace.getAllBlocks(false)
      .some((block) => block.type === 'music_song_playing' && isIdMode(block));
  const needsEverySong = usesSongById || usesSongPlayingByNumber;
  // Whether this project's "When song has stopped playing" watches ever
  // need to filter by which specific song stopped (music_song_stopped_by_id,
  // by name or by ID), rather than firing for whichever song happens to stop -
  // gates musicJustStoppedSongVarName's  reservation below (see its
  // comment) the same way usesSongById gates musicPlayByIdArgVarName's.
  const usesFilteredSongStopped = workspace.getAllBlocks(false)
      .some((block) => block.type === 'music_song_stopped_by_id');
  const referencedIds = new Set();
  workspace.getAllBlocks(false).forEach((block) => {
    if (block.type === 'music_play_song' && !isIdMode(block)) referencedIds.add(`${block.getFieldValue('SONG')}`);
  });
  const songRefs = needsEverySong ?
    processSongsStorageDefaults(useSongsStorage()).songs.map(({id}) => `${id}`) :
    [...referencedIds];
  if (!songRefs.length) return null;

  const soundEffects = processSoundEffectsStorageDefaults(useSoundEffectsStorage()).soundEffects;
  const config = (configurationStorage && configurationStorage.value) || {};

  // A stale/unmatched dropdown value (see findSongById), or a song whose
  // sequence is empty (nothing to ever actually play), is silently dropped
  // rather than compiled in as a dead entry.
  const resolvedSongs = songRefs
      .map((id) => ({id, song: findSongById(id)}))
      .filter(({song}) => song && songClips(song).length > 0);
  if (!resolvedSongs.length) return null;

  // Union of every channel ANY included song actually uses - drives dev var
  // reservation for the whole project (see bbasic.js's init()), the same
  // resource a single song's  channels used to drive alone.
  const channels = new Set();
  resolvedSongs.forEach(({song}) => musicChannelsUsedBySong(song).forEach((channel) => channels.add(channel)));

  // Which channels each WATCHED instrument (see resolveNotePlayedInstruments)
  // is actually assigned to on any track, across every included song's every
  // pattern - lets generateMusicChecks skip a channel's  dispatch
  // entirely for an instrument that channel could never play (e.g. a
  // melody-only instrument never assigned to the drum channel), instead of
  // emitting - and running, on literally every note fetch - a comparison
  // against an index that channel will never see. Harmless if slightly
  // over-inclusive (an empty track still counts): this is a dispatch-size/
  // cycle optimization only, never a correctness requirement, since the
  // watch's  flag bit (see resolveMusicEventFlags'  notePlayed map)
  // only ever actually gets set when temp1's packed nibble genuinely
  // matches.
  const notePlayedChannelsById = new Map();
  if (notePlayedIndexById.size) {
    resolvedSongs.forEach(({song}) => {
      (song.patterns || []).forEach((pattern) => {
        (pattern.tracks || []).forEach((track) => {
          const id = `${track.soundEffectId}`;
          if (!notePlayedIndexById.has(id)) return;
          if (!notePlayedChannelsById.has(id)) notePlayedChannelsById.set(id, new Set());
          // (A row set to "Any (lane)" plays on the lanes of its pattern's clips.)
          const lanes = track.channel === LANE_CHANNEL ?
            songClips(song).filter((clip) => `${clip.patternId}` === `${pattern.id}`).map((clip) => clip.lane) : [0];
          lanes.forEach((lane) => notePlayedChannelsById.get(id).add(trackChannel(track, lane)));
        });
      });
    });
  }

  // Every distinct AUDC|arpeggioSpeed<<4 "instrument" byte actually used by
  // any AUDIBLE note (audv > 0 - a rest's  placeholder audc=0 would
  // otherwise falsely register as its  distinct "instrument") in any
  // pattern any included song's sequence actually references, deduplicated
  // project-wide (not per-channel/per-pattern) into one small shared lookup
  // table - see musicInstrumentTableName/generateMusicChecks'
  // INSTRUMENT_CHANGE_SENTINEL handling for where this gets used. Assigned
  // index in first-seen order, walked here in its  pass (calling
  // flattenPatternEvents a second time - it's pure, so this is safe, just
  // some repeated compile-time work) SPECIFICALLY so every table index is
  // already known and stable before eventsToPages below ever needs to
  // reference one - a table built up lazily DURING that same pass could
  // assign a different index to the same instrument depending on which
  // channel or pattern happened to encode it first, silently corrupting
  // playback for whichever channel didn't "win" that race.
  const instrumentSets = [];
  const instrumentIndexByKey = new Map();
  const getInstrumentIndex = (set) => {
    const key = instrumentSetKey(set);
    if (instrumentIndexByKey.has(key)) return instrumentIndexByKey.get(key);
    const index = instrumentSets.length;
    // A marker holds the index in 1 byte and an index must stay clear of the sentinels (252 and up).
    if (index >= VOLUME_MARKER_BASE) throw new Error('The music uses more than 223 different instruments (sound type, volume, arpeggio and watch).');
    instrumentSets.push(set);
    instrumentIndexByKey.set(key, index);
    return index;
  };
  resolvedSongs.forEach(({song}) => {
    songUnits(song).forEach(({pattern, lane}) => {
      const perChannel = flattenPatternEvents(song, pattern, channels, soundEffects, config, notePlayedIndexById, null, lane);
      Object.entries(perChannel).forEach(([channel, events]) => {
        events.forEach((event) => {
          if (!isRestEvent(event)) getInstrumentIndex(instrumentSetOf(event));
        });
      });
    });
  });

  // Whether ANY pattern, from ANY included song, ever plays an enveloped
  // note on this channel - needed BEFORE the real encoding pass below runs
  // (not derived incrementally as it goes), because generateMusicChecks'
  // duration-byte read (see its  hasEnvelope comment) masks off bit 7
  // per CHANNEL, project-wide, not per pattern. Passing this precomputed,
  // already-global flag into flattenPatternEvents (as channelHasEnvelopeOverride)
  // makes its  duration-byte chunking use the exact same scope the reader
  // will use - previously it recomputed a PATTERN-local hasEnvelope instead
  // (see flattenPatternEvents'  now-updated comment), so a channel mixing
  // one enveloped pattern with another, ordinary pattern could legitimately
  // write a long rest/note's duration byte with bit 7 set as part of the raw
  // frame count in the ordinary pattern, which the reader then silently
  // stripped 128 frames from - cutting that note/rest short and reported as
  // "missing notes", including on channels/notes that never enabled envelope
  // themselves at all. Computed the same way channelHasEnvelope itself is
  // (musicChannelHasEnvelope on flattenPatternEvents'  un-chunked-scope-
  // agnostic output - envelope presence survives chunking regardless of
  // maxFrames, see flattenPatternEvents'  isFinalChunk handling), just
  // run as its  pre-pass, mirroring instrumentBytes' pre-pass just above.
  const channelHasEnvelopeGlobal = {};
  channels.forEach((channel) => {
    channelHasEnvelopeGlobal[channel] = false;
  });
  resolvedSongs.forEach(({song}) => {
    songUnits(song).forEach(({pattern, lane}) => {
      const perChannel = flattenPatternEvents(song, pattern, channels, soundEffects, config, notePlayedIndexById, null, lane);
      Object.entries(perChannel).forEach(([channel, events]) => {
        if (musicChannelHasEnvelope(events)) channelHasEnvelopeGlobal[channel] = true;
      });
    });
  });

  // Whether a "Play sound" block (soundfx_play or simple_sound_set) exists
  // anywhere in the project that could ever hand this SPECIFIC channel's
  // hardware output back and forth with music - see generateMusicChecks'
  // resumeCheck/suppressibleWrite, which used to be generated for every
  // music channel unconditionally as soon as ANY music existed at all,
  // regardless of whether anything on that channel ever actually shared it
  // with a sound effect. That cost 3 extra branch checks every single frame
  // per channel (durationVar<>1/!activeBit/indexVar<3) plus an extra branch
  // wrapping every register write during a note fetch, for a feature a
  // project not actually interleaving sound effects with that channel's
  // music never uses - channnel{channel}duration would just permanently
  // read 0, so every one of those checks always took its  no-op branch.
  // CHANNEL is a fixed dropdown field on both block types (not a runtime
  // expression), so which channel each one targets is fully known here at
  // compile time, same reasoning as soundEffectChannelHasEnvelope in
  // soundfx.js.
  const channelHasSoundEffectDuration = {};
  channels.forEach((channel) => {
    channelHasSoundEffectDuration[channel] = workspace.getAllBlocks(false).some((block) =>
      (block.type === 'soundfx_play' || block.type === 'simple_sound_set') && block.isEnabled() &&
      `${block.getFieldValue('CHANNEL')}` === `${channel}`);
  });

  const channelPages = {};
  // Whether any note of the project starts a note of a watched instrument (see resolveNotePlayedInstruments): only then do the
  // instrument tables have the watch index.
  let anyWatch = false;
  // Which channels have a note with a volume other than the one of its instrument (a volume marker before it).
  const channelHasVolumeMarkers = {};
  const channelHasPackedVolumes = {};
  const channelHasFixedNotes = {};
  const channelHasTunedNotes = {};
  const channelHasNoWatchMarkers = {};
  const channelHasEnvelope = {};
  const channelHasArpeggio = {};
  // Parallel to channelPages[channel] - which song's  songId contributed
  // each page (patterns aren't shared across songs, so every page in the
  // combined array belongs to exactly one song, even once several songs'
  // pages are concatenated together here). Purely for the Generated
  // Code tab's "rem" labels on each data table (see songLabel/
  // generateMusicDataTables below) - nothing here reads it back at runtime.
  const channelPageSongIds = {};
  channels.forEach((channel) => {
    channelPages[channel] = [];
    channelHasEnvelope[channel] = false;
    channelHasVolumeMarkers[channel] = false;
    channelHasPackedVolumes[channel] = false;
    channelHasFixedNotes[channel] = false;
    channelHasTunedNotes[channel] = false;
    channelHasNoWatchMarkers[channel] = false;
    channelHasArpeggio[channel] = false;
    channelPageSongIds[channel] = [];
  });

  const songs = resolvedSongs.map(({id, song}, songIndex) => {
    // The song's clips (see songClips in blocks/music.js): a song made before the playlist has its sequence as clips on lane 0, one after the
    // other. The repeat count is capped at MAX_SEQ_REPEAT_COUNT (16): the runtime repeat counter is a nibble (see musicSeqRepeatVarName).
    const placed = Array.isArray(song.clips) && song.clips.length > 0;
    const allClips = songClips(song);
    const clips = songPlayedClips(song, allClips);
    // unitStartPage[channel][key] = which page (an index into the COMBINED channelPages array, spanning every included song) a unit's data
    // (a pattern as one of its clips plays it, see songUnits, or a rest) starts at.
    const unitStartPage = {};
    channels.forEach((channel) => {
      unitStartPage[channel] = {};
    });
    // How long each unit plays (frames), and on which channels it has notes.
    const unitFrames = {};
    const unitNotes = {};
    // The notes of the voice instruments of each unit, by the watch index of the instrument: the key of the phrase of each (see speech.js), in the
    // order the watch fires. The channel they are on is kept too: the program counts the firings of an instrument, so they must all be on one channel.
    const patternVoice = {};
    const voiceChannels = {};
    // A unit's events as pages of the channel's data. A unit whose bytes are the same as those of one already stored (a pattern repeated with
    // another name, a copy that was never edited, a rest as long as another) is read from there: the pages of the two are the same run of
    // tables, so they are stored once.
    const storeUnit = (channel, key, events) => {
      const pages = eventsToPages(events, getInstrumentIndex, isChipChannel(channel));
      const stored = channelPages[channel];
      const sameRun = (start) => pages.every((page, i) => stored[start + i] && stored[start + i].join() === page.join());
      let sharedStart = -1;
      for (let start = 0; start + pages.length <= stored.length && sharedStart === -1; start++) {
        if (sameRun(start)) sharedStart = start;
      }
      if (sharedStart !== -1) {
        unitStartPage[channel][key] = sharedStart;
      } else {
        unitStartPage[channel][key] = stored.length;
        channelPages[channel].push(...pages);
        pages.forEach(() => channelPageSongIds[channel].push(id));
      }
      if (channelPages[channel].length > MAX_MUSIC_PAGES) {
        throw new Error(`Combined music data needs ${channelPages[channel].length} data tables on ` +
          `channel ${channel} (summed across every song used for playback), but only ${MAX_MUSIC_PAGES} ` +
          'are supported per channel currently - try shorter/simpler songs, or fewer of them.');
      }
    };

    songUnits(song).forEach(({key, pattern, lane}) => {
      const perChannel = flattenPatternEvents(song, pattern, channels, soundEffects, config, notePlayedIndexById,
          channelHasEnvelopeGlobal, lane);
      patternVoice[key] = {};
      unitNotes[key] = {};
      unitFrames[key] = 0;
      Object.entries(perChannel).forEach(([channel, events]) => {
        events.filter((event) => event.speech !== null && event.speech !== undefined && Number(event.notePlayedIndex) > 0).forEach((event) => {
          const np = Number(event.instrumentNp);
          if (!patternVoice[key][np]) patternVoice[key][np] = [];
          patternVoice[key][np].push({key: event.speech, frames: event.speechFrames || 0});
          if (!voiceChannels[np]) voiceChannels[np] = new Set();
          voiceChannels[np].add(channel);
        });
      });
      Object.entries(perChannel).forEach(([channel, events]) => {
        unitFrames[key] = Math.max(unitFrames[key], events.reduce((sum, event) => sum + event.frames, 0));
        unitNotes[key][channel] = events.some((event) => !isRestEvent(event));
        storeUnit(channel, key, events);
        if (musicChannelHasEnvelope(events)) channelHasEnvelope[channel] = true;
        if (musicChannelHasArpeggio(events)) channelHasArpeggio[channel] = true;
        if (events.some((event) => Number(event.notePlayedIndex) > 0 && !isRestEvent(event))) anyWatch = true;
        const channelChip = isChipChannel(channel);
        events.forEach((event) => {
          const mode = volumeModeOf(event, channelChip);
          if (mode === 1) channelHasPackedVolumes[channel] = true;
          if (!isRestEvent(event)) {
            if (isHitEvent(event)) channelHasFixedNotes[channel] = true;
            else channelHasTunedNotes[channel] = true;
            if (channelChip && Number(event.notePlayedIndex) === 0 && Number(event.instrumentNp) !== 0) channelHasNoWatchMarkers[channel] = true;
          }
          if (mode === 2) channelHasVolumeMarkers[channel] = true;
        });
      });
    });

    const {timeline, hasNotes, entries} = songChannelLists(song, id, clips, placed, channels, unitFrames, unitNotes);
    channels.forEach((channel) => {
      entries[channel].filter((entry) => entry.rest !== undefined).forEach((entry) => {
        if (unitStartPage[channel][`rest${entry.rest}`] === undefined) storeUnit(channel, `rest${entry.rest}`, musicRestEvents(entry.rest));
      });
    });
    const startPageOf = (channel, entry) => unitStartPage[channel][entry.rest !== undefined ? `rest${entry.rest}` : entry.key] ?? 0;

    // This song's  start page in the COMBINED per-channel table, and the start page of each entry of each channel's list: several entries of
    // the same unit all resolve to its (single) start page, which is how the same bytes are read from more than one place without being
    // stored more than once.
    const sequenceStartPage = {};
    const channelStartPage = {};
    const sequenceLengths = {};
    channels.forEach((channel) => {
      sequenceStartPage[channel] = entries[channel].map((entry) => startPageOf(channel, entry));
      channelStartPage[channel] = sequenceStartPage[channel][0] ?? 0;
      sequenceLengths[channel] = entries[channel].length;
    });
    const sequenceLength = Math.max(0, ...Object.values(sequenceLengths));
    // How many times each entry plays before the list moves on (see musicSeqRepeatVarName/generateMusicChecks), packed in the nibble layout
    // of the runtime counters: channel 0's repeats left in the low nibble and channel 1's in the high one, and in a second table (only when
    // they differ from the first) channel 2's and 3's. A channel that is not used takes the first channel's count.
    const firstChannel = [...channels][0];
    const repeatsLeft = (channel, i) => {
      // (The song's channels are numbers.)
      const list = entries[channels.has(Number(channel)) ? channel : firstChannel] || [];
      return list[i] && list[i].count ? list[i].count - 1 : 0;
    };
    const packed = (low, high) => Array.from({length: sequenceLength}, (_, i) => repeatsLeft(low, i) + repeatsLeft(high, i) * 16);
    const sequenceRepeatPacked = packed('0', '1');
    const packedB = packed('2', '3');
    const sequenceRepeatPackedB = packedB.join() === sequenceRepeatPacked.join() ? null : packedB;

    // Where each clip's "sequence chip" events are told (see clipPlace): the entry of the clip on the channel that tells the song's events (the
    // lowest one the song uses) when it plays there, otherwise on the first channel it plays on with notes, or on at all.
    const primary = primaryChannelFor({channelsUsed: musicChannelsUsedBySong(song)});
    // (By the clip's place among all the song's clips, as the chip ids count them, see chipIdToSeqIndex.)
    const clipPlaces = allClips.map(() => null);
    timeline.forEach(({clip, index}) => {
      const placeOn = (channel) => {
        const seqIndex = (entries[channel] || []).findIndex((entry) => entry.clipIndex === index);
        return seqIndex === -1 ? null : {channel: `${channel}`, seqIndex};
      };
      const sorted = [...channels].sort((a, b) => Number(a) - Number(b));
      clipPlaces[clip.sourceIndex] = placeOn(primary) || sorted.map((channel) => (hasNotes(timeline[index], channel) ? placeOn(channel) : null))
          .find(Boolean) || sorted.map(placeOn).find(Boolean) || null;
    });

    // The notes of each voice instrument over the whole song (an entry that repeats gives its notes again): what the program says, one at each
    // firing of the watch of the instrument. The program counts them, so a voice instrument has all its notes of a song on one channel.
    const voiceNotes = {};
    Object.entries(voiceChannels).forEach(([np, usedChannels]) => {
      if (usedChannels.size > 1) {
        throw new Error('A voice instrument has notes on both channels in one song: the program says its words in the order of its notes, so its notes have to stay on one channel.');
      }
      const voiceChannel = [...usedChannels][0];
      voiceNotes[np] = entries[voiceChannel].filter((entry) => entry.key !== undefined)
          .flatMap(({key, count}) => Array.from({length: count}, () => (patternVoice[key] && patternVoice[key][np]) || []).flat());
    });

    return {
      songId: id,
      songIndex,
      voiceNotes,
      channelsUsed: musicChannelsUsedBySong(song),
      channelStartPage,
      sequenceStartPage,
      sequenceRepeatPacked,
      sequenceRepeatPackedB,
      // The number of entries of each channel's list (they differ only when clips play at the same time), and the most of them.
      sequenceLengths,
      sequenceLength,
      // The most repeats left an entry of each channel's list starts with (see musicPosLayout).
      repeatsMax: Object.fromEntries([...channels].map((channel) =>
        [channel, Math.max(0, ...entries[channel].map((entry) => (entry.count || 1) - 1))])),
      clipPlaces,
      // The most plays (an entry repeated counts each time) of any channel's list: more than 1 needs the sequence position.
      totalSteps: Math.max(0, ...[...channels].map((channel) => entries[channel].reduce((sum, entry) => sum + (entry.count || 1), 0))),
    };
  });

  // Prototype: one cumulative offset per song (songSeqOffset[i] = sum of
  // every earlier song's  sequenceLength) - where that song's  slice
  // starts within the combined tables below, once combinedSeqTables is on.
  // Computed regardless of songs.length (cheap either way), but only
  // actually consulted by generateMusicChecks/generateMusicDataTables when
  // combinedSeqTables is true.
  let cumulative = 0;
  const songSeqOffset = songs.map((song) => {
    const offset = cumulative;
    cumulative += song.sequenceLength;
    return offset;
  });
  // Only worth doing (and only valid at all) once there's more than one
  // song to actually combine, and only once the combined table fits in a
  // single "data" block's  MAX_DATA_TABLE_VALUES limit - a project with
  // either many songs or long sequences falls back to the original
  // per-song table + if-chain dispatch instead (see musicSeqTableName),
  // exactly as before this prototype existed.
  // A song whose channels' lists differ in length (clips at the same time) checks the length of each channel's list (see generateMusicChecks), and
  // the combined tables, whose offsets are one for every channel, are not used then.
  const seqLenPerChannel = songs.some((song) => Object.values(song.sequenceLengths).some((length) => length !== song.sequenceLength));
  const combinedSeqTables = songs.length > 1 && cumulative <= MAX_DATA_TABLE_VALUES && !seqLenPerChannel;

  return {
    songs,
    channels: [...channels],
    channelPages,
    channelPageSongIds,
    channelHasEnvelope,
    channelHasArpeggio,
    channelHasSoundEffectDuration,
    usesSongById,
    usesFilteredSongStopped,
    songSeqOffset,
    combinedSeqTables,
    notePlayedChannelsById,
    // The shared instrument lookup table (see its  build pass above) -
    // one AUDC|arpeggioSpeed<<4 byte per distinct instrument actually used,
    // in stable index order. Empty (never emitted as a real "data" table -
    // see generateMusicDataTables) for a project with no audible notes at
    // all.
    instrumentBytes: instrumentSets.map((set) => set.byte),
    // The lines of the instrument tables (see instrumentSetOf), in index order.
    instrumentSets,
    hasWatch: anyWatch,
    channelHasVolumeMarkers,
    channelHasPackedVolumes,
    channelHasFixedNotes,
    channelHasTunedNotes,
    channelHasNoWatchMarkers,
    // True as soon as ANY included song has ANY group repeating more than
    // once - gates whether musicSeqRepeatVarName/musicSeqRepeatTableName are
    // reserved/generated at all (see bbasic.js's dev-var reservation and
    // generateMusicChecks/generateMusicDataTables below), so a project with
    // no repeated patterns pays nothing extra for this feature.
    hasRepeats: songs.some((song) => [...song.sequenceRepeatPacked, ...(song.sequenceRepeatPackedB || [])].some((packed) => packed > 0)),
    seqLenPerChannel,
    // A second table of repeats for channels 2 and 3 (see sequenceRepeatPackedB).
    repeatTablesB: songs.some((song) => song.sequenceRepeatPackedB),
    // Each channel's page, list position and repeats left in one byte where they fit (see musicPosLayout).
    posLayout: Object.fromEntries([...channels].map((channel) => [channel, musicPosLayout(songs, channel, channelPages[channel].length,
        songs.length > 1 || songs[0].totalSteps > 1, songs.some((song) => [...song.sequenceRepeatPacked, ...(song.sequenceRepeatPackedB || [])]
            .some((packed) => packed > 0)))])),
  };
};

// Reserves every dev var the music player's  generated code (see
// generateMusicChecks below) actually needs, called once from bbasic.js's
// init() - moved here (rather than left inline there) so every "does
// this project actually need this specific var" decision lives right next
// to the rest of this file's  music-generation logic instead of split
// across two files. Pure bookkeeping, no runtime behavior change from
// however bbasic.js called this same sequence of reserveDevVar calls
// before this was extracted.
//
// reserveDevVar itself stays a callback (not imported) since it closes over
// bbasic.js's  nameDB_/routeDevVar state, which this file has no access
// to and shouldn't need to.
// @param {function(string): string} reserveDevVar
// @param {function(string, string=): {read: string, write: string}} reserveDevVarRW
//     Superchip's read/write pool (see generators/bbasic.js's comment on
//     it), used here for musicIndexVarName/musicPageVarName/
//     musicLastAudcVarName - each is a plain scalar read/write/if-compare/
//     table-index everywhere it's touched (checked by hand against every
//     call site in generateMusicChecks below), never a raw-asm "dec"/"inc"
//     target the way musicTimerVarName is (see its "dec timerVar" in
//     channelBody), which the RW pool's split read/write physical addresses
//     can't support - so musicTimerVarName stays on the ordinary reserveDevVar
//     pool.
// @param {?Object} music this.projectMusic - a no-op if null (nothing here
//     is worth reserving without real music to play).
// @param {{general: ?Object, pairs: Map, byChipId: Map, notePlayed: Map}} musicEventFlags
//     this.musicEventFlags (see resolveMusicEventFlags).
// The channels one player plays (see the shared player in generateMusicChecks): on standard and PXE the TIA's two channels, when both play;
// on DPC+ the chip's voices that play (two or three, voices next to each other: X reaches the voice's NOTE register), with no arpeggio and
// no sound effect on them. The project has no sound volume limit (whose code uses X) and no AtariVox voice instrument, the channels' page,
// list position and repeats left fit one byte (the layout of all: the most bits any needs), and the player's tables fit an index (255
// entries). Null: each channel has its code, as before. chip: the group is the chip's (its notes are written to the chip's registers).
export const musicSharedGroup = (music, config, soundMaxVolumeUsed) => {
  if (!music || !config || soundMaxVolumeUsed) return null;
  const chip = config.kernel === 'dpcplus' && !isPxe(config);
  const channels = chip ? ['0', '2', '3'].filter((channel) => music.channelPages[channel] && isChipChannel(channel)) : ['0', '1'];
  if (channels.length < 2 || !channels.every((channel) => music.channelPages[channel])) return null;
  if (music.songs.some((song) => Object.keys(song.voiceNotes || {}).length)) return null;
  if (chip) {
    const voices = channels.map((channel) => Number(chipNoteRegister(channel).slice(4)));
    if (voices.some((voice, i) => i && voice !== voices[i - 1] + 1)) return null;
    if (channels.some((channel) => (music.channelHasArpeggio || {})[channel] || (music.channelHasSoundEffectDuration || {})[channel])) return null;
  }
  const pages = channels.reduce((sum, channel) => sum + music.channelPages[channel].length, 0);
  const entries = music.songs.reduce((sum, song) => sum + channels.reduce((count, channel) =>
    count + (song.sequenceLengths[channel] ?? song.sequenceLength), 0), 0);
  if (pages > 255 || entries > 255 || music.songs.length * channels.length > 255) return null;
  const most = (key) => Math.max(...channels.map((channel) => music.posLayout[channel][key]));
  const pageBits = most('pageBits');
  const seqBits = most('seqBits');
  const repBits = most('repBits');
  if (pageBits + seqBits + repBits > 8) return null;
  // (Above those bits, when they fit: the arpeggio's countdown, as many bits as the fastest speed of the project's instruments needs (4 for
  // 8 to 15), and the length of the note being played, 2 bits: the resume after a sound effect reads the note from its start, the position
  // less that. In the same bits when the channels from the first to the last with an arpeggio have no sound effect and the other way round
  // (each channel uses only the one it has). When both do not fit, the one that saves more bytes; the other has a byte: the countdown, or
  // the note's start.)
  const used = pageBits + seqBits + repBits;
  const topSpeed = Math.max(1, ...(music.instrumentSets || []).map((set) => set.speedRange & 15));
  const counterBits = Math.max(1, Math.ceil(Math.log2(topSpeed + 1)));
  const has = (map) => channels.map((channel) => !!(map || {})[channel]);
  const arpOn = has(music.channelHasArpeggio);
  const resumeOn = has(music.channelHasSoundEffectDuration);
  const span = (on) => (on.includes(true) ? [on.indexOf(true), on.lastIndexOf(true)] : null);
  const within = (range, on) => !!range && on.some((value, slot) => value && slot >= range[0] && slot <= range[1]);
  const arpAny = arpOn.includes(true);
  const resumeAny = resumeOn.includes(true);
  const apart = !within(span(arpOn), resumeOn) && !within(span(resumeOn), arpOn);
  let counterShift = null;
  let lenShift = null;
  if (arpAny && resumeAny && apart && used + Math.max(counterBits, 2) <= 8) {
    counterShift = used;
    lenShift = used;
  } else if (used + (arpAny ? counterBits : 0) + (resumeAny ? 2 : 0) <= 8) {
    counterShift = arpAny ? used : null;
    lenShift = resumeAny ? used + (arpAny ? counterBits : 0) : null;
  } else if (arpAny && resumeAny) {
    const arpCount = arpOn.filter(Boolean).length;
    const resumeCount = resumeOn.filter(Boolean).length;
    if (used + counterBits <= 8 && arpCount >= resumeCount) counterShift = used;
    else if (used + 2 <= 8) lenShift = used;
    else if (used + counterBits <= 8) counterShift = used;
  }
  return {channels, chip, layout: {packed: used > 0, pageBits, seqBits, repBits, seqShift: pageBits, repShift: pageBits + seqBits,
    pageMask: (1 << pageBits) - 1, seqMask: ((1 << seqBits) - 1) << pageBits, repMask: ((1 << repBits) - 1) << (pageBits + seqBits),
    counterShift, counterBits, lenShift}};
};
export const reserveMusicDevVars = (reserveDevVar, reserveDevVarRW, music, musicEventFlags, shared = {}) => {
  if (!music) return;
  const multiSong = music.songs.length > 1;
  // totalSteps (real repeats included), not sequenceLength (now a GROUP
  // count - see resolveProjectMusic above) - see buildMusicPlayResetBody's
  // comment for why those two differ.
  const multiSeq = multiSong || music.songs[0].totalSteps > 1;
  // The channels one player plays (see musicSharedGroup): each field of their variables is a block (the field's bytes side by side, a byte
  // for each channel), so the player reaches a channel's by an index (lda field,x); they keep their names for every other use.
  music.shared = shared.reserveDevVarBlock ? musicSharedGroup(music, shared.config, shared.soundMaxVolumeUsed) : null;
  // Its bits: the music flags' spare bits the event watches left (see musicFlagsSpareBits) when there is one for each channel; otherwise the
  // flag pool's, and when the variables ran out with those (spreadOff, see generators/bbasic.js) the spare bits there are: bit 0 and one for
  // each channel that can wait, from the second (with 2 bits only the second channel waits), or none (with fewer than 2).
  // music.spreadSlots: how many channels after the first can wait.
  music.spread = musicSpreadBits(music, shared.config).length > 0;
  music.spreadFlagBits = null;
  if (music.spread) {
    const n = music.shared.channels.length;
    const claims = musicEventFlags ? [musicEventFlags.general, ...musicEventFlags.pairs.values(), ...musicEventFlags.byChipId.values(),
      ...musicEventFlags.notePlayed.values()] : [];
    const taken = new Set(claims.filter((claim) => claim && claim.varName === musicFlagsVarName()).map((claim) => claim.bit));
    const free = musicFlagsSpareBits(music.shared.channels).filter((bit) => !taken.has(bit));
    if (free.length >= n || (shared.spreadOff && free.length >= 2)) music.spreadFlagBits = free.slice(0, n);
    else if (shared.spreadOff) music.spread = false;
    music.spreadSlots = music.spreadFlagBits ? music.spreadFlagBits.length - 1 : n - 1;
  }
  if (music.shared) {
    const group = music.shared.channels;
    group.forEach((channel) => {
      music.posLayout[channel] = music.shared.layout;
    });
    const blocks = musicSharedFields(music).map((field) => {
      const {lo, hi} = musicSharedFieldRange(music, field);
      return group.slice(lo, hi + 1).map((channel) => [field.name(channel), field.text(channel)]);
    });
    blocks.forEach((block) => shared.reserveDevVarBlock(block));
    const names = blocks.flat();
    // (The read and write sides of these Superchip pairs are the same name: the bytes are in the block.)
    [musicIndexVarName, musicLastAudcVarName, musicStartVarName].forEach((nameOf) => group.forEach((channel) => {
      if (!names.some(([canonical]) => canonical === nameOf(channel))) return;
      const name = reserveDevVar(nameOf(channel));
      shared.rwPairs[nameOf(channel)] = {read: name, write: name};
    }));
  }
  for (const channel of Object.keys(music.channelPages)) {
    if (music.shared && music.shared.channels.includes(channel)) continue;
    reserveDevVarRW(musicIndexVarName(channel), 'this channel\'s position within its current pattern');
    reserveDevVar(musicTimerVarName(channel), undefined, 'this channel\'s frames-left-on-current-note countdown');
    // Only reserved once this channel actually plays some real (audible)
    // note - a channel with nothing but rests, or no data at all, never
    // hits an INSTRUMENT_CHANGE_SENTINEL marker and so never needs this
    // (see musicLastAudcVarName's  comment).
    if (music.instrumentBytes.length) {
      reserveDevVarRW(musicLastAudcVarName(channel), 'this channel\'s last-played AUDC value');
    }
    // (A TIA channel whose page/position/repeats byte has two bits to spare keeps the length of the note being played there instead, see
    // the decode: the resume after a sound effect reads the note from the position less it.)
    const layout = music.posLayout[channel];
    const usedBits = layout.pageBits + layout.seqBits + layout.repBits;
    if (music.channelHasSoundEffectDuration[channel] && layout.packed && !isChipChannel(channel) && usedBits + 2 <= 8) {
      music.posLayout[channel] = {...layout, lenShift: usedBits};
    } else if (music.channelHasSoundEffectDuration[channel]) {
      reserveDevVarRW(musicStartVarName(channel), 'this channel\'s where the note being played starts in its data');
    }
    // Only reserved for a channel with at least one arpeggiating note (see
    // musicChannelHasArpeggio/channelHasArpeggio) - per-channel gated so a
    // project that never touches arpeggio anywhere pays nothing extra for
    // it, same reasoning as musicLastAudcVarName just above.
    // (The arpeggio's speed and range are read from the instrument's line of _musicInstrArpSpeed when they are needed, by the channel's
    // instrument byte: no byte for them.)
    if (music.channelHasArpeggio[channel]) {
      reserveDevVar(musicArpCounterPhaseVarName(channel), undefined,
          'this channel\'s arpeggio: frame countdown/cycle position packed byte');
      reserveDevVar(musicArpBaseIntervalVarName(channel), undefined, 'this channel\'s arpeggio: base note\'s pitch');
    }
    // Only reserved when this channel's  combined data spans more than
    // one page - see generateMusicChecks'  comment on pageVar for why a
    // single-page channel has no use for it at all, even once the song has
    // more than one sequence position (confirmed directly as a real, pure
    // waste in an earlier version of this: a whole dev var reserved and
    // written to on every pattern transition for a value nothing
    // downstream ever read back).
    // (Packed: the page, list position and repeats left in one byte, see musicPosLayout.)
    if (music.posLayout[channel].packed) {
      reserveDevVar(musicPosVarName(channel), undefined, 'this channel\'s data-table page, position in its list and repeats left, packed');
      continue;
    }
    if (music.channelPages[channel].length > 1) {
      reserveDevVarRW(musicPageVarName(channel), 'this channel\'s current data-table page');
    }
    if (multiSeq) {
      reserveDevVar(musicSeqPosVarName(channel), undefined, 'this channel\'s position within the song sequence');
    }
  }
  // (The shared repeat counters only for channels whose repeats are not packed with their page and position.)
  const unpackedRepeats = (pair) => Object.keys(music.channelPages).some((channel) => pair.includes(channel) && !music.posLayout[channel].packed);
  // Only reserved once the project actually has a repeated pattern
  // somewhere (see musicSeqRepeatVarName's  comment) - a project with
  // none pays nothing extra for this feature. ONE shared var for every
  // channel (not per-channel - see musicSeqRepeatVarName's  comment on
  // the packed-nibble layout), reserved once here regardless of how many
  // channels the project actually uses.
  if (multiSeq && music.hasRepeats) {
    if (unpackedRepeats(['0', '1'])) reserveDevVar(musicSeqRepeatVarName(), undefined, 'shared packed-nibble repeat counters, channels 0 and 1');
    if (dpcPlusPlan && (dpcPlusPlan.isChannel(2) || dpcPlusPlan.isChannel(3)) && unpackedRepeats(['2', '3'])) {
      reserveDevVar(musicSeqRepeatVarName(2), undefined, 'packed-nibble repeat counters, channels 2 and 3');
    }
  }
  // One shared byte for playing/loop/justStopped plus every channel's
  // active flag (see musicFlagsVarName's comment) - used to cost 3 vars
  // plus 1 more per channel by itself.
  reserveDevVar(musicFlagsVarName(), undefined, 'shared playing/loop/stopped/per-channel-active bit-flags byte');
  // Only reserved once this project's  music event watches (sequence-
  // chip-finished AND note-played-by-instrument, sharing one pool - see
  // resolveMusicEventFlags'  comment) actually need it beyond
  // musicFlagsVarName's  2 free spare bits - exactly as many overflow
  // bytes as musicEventFlags.overflowByteCount says, no more.
  for (let i = 0; i < musicEventFlags.overflowByteCount; i++) {
    reserveDevVar(musicEventFlagsOverflowVarName(i), undefined, 'extra music-event watch bits, once musicFlagsVarName\'s spares run out');
  }
  // Only needed once the project references more than one song (see
  // musicSongIndexVarName/musicSeqLenVarName's  comments) - a
  // single-song project keeps using a literal constant instead, same as it
  // always has, zero extra dev-var cost.
  if (multiSong) {
    reserveDevVar(musicSongIndexVarName(), undefined, 'which song is currently selected');
    // (Read only by the code of a channel outside the shared player whose list lengths are the same in every song; the shared player has
    // a table of them.)
    music.seqLenVar = !music.seqLenPerChannel &&
      Object.keys(music.channelPages).some((channel) => !(music.shared && music.shared.channels.includes(channel)));
    if (music.seqLenVar) reserveDevVar(musicSeqLenVarName(), undefined, 'that song\'s sequence length');
    // ("Play song by ID" passes its song in temp1, read at once by the dispatch, see musicPlayByIdArgVarName.)
    // Only "When song [name]/[id] has stopped playing" actually reads/writes
    // this - the plain "When song has stopped playing" (no song specified)
    // never needs to know WHICH song stopped, so a project using only that
    // one pays nothing extra for it.
    if (music.usesFilteredSongStopped) {
      reserveDevVar(musicJustStoppedSongVarName(), undefined,
          'which song (its songIndex) most recently stopped, for the "by id"/"by number" song-stopped watches');
    }
  }
};

export default (Blockly) => {
  // A dev-var canonical name only becomes an actual bBasic letter once
  // nameDB_.getName() resolves it - reserved once in bbasic.js's
  // pre-scan (before letters are handed out), then re-resolved here at every
  // call site, exactly like collisionMoveOldXVar/canonicalDistanceVarName.
  const resolveVar = (canonicalName) =>
    Blockly.BBasic.nameDB_.getName(canonicalName, Blockly.Names.DEVELOPER_VARIABLE_TYPE);

  // musicIndexVarName/musicPageVarName/musicLastAudcVarName route through
  // Superchip's read/write pool instead (see reserveMusicDevVars' comment
  // on why) - already reserved by the time any generator here runs
  // (bbasic.js's init() always runs first), so this is a plain lookup, same
  // convention as generators/bbasic/function.js's resolveRW.
  const resolveRW = (canonicalName) => Blockly.BBasic.superchipRwPairs[canonicalName];

  // "Play song", by name and by ID.
  const generatePlaySong = (block) => {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return 'rem Song not found\n';
    const loop = block.getFieldValue('LOOP') === 'TRUE' ? 1 : 0;
    const flagsVar = resolveVar(musicFlagsVarName());

    let resetCode;
    if (music.songs.length === 1) {
      // Exactly the pre-multi-song behavior - one song, no per-song
      // dispatch needed at all regardless of which block type triggered it
      // (a song picked by ID - see pickSong's  comment in blocks/music.js -
      // doesn't even have its SONG_ID read in this case). The per-channel reset is
      // shared as its  subroutine (see MUSIC_PLAY_RESET_NAME) once the
      // project has more than one "Play song" call site targeting this one
      // song - a single call site is cheaper left plain inline, since a
      // real subroutine call costs its "gosub"/"return" overhead the
      // shared copy doesn't recoup until a second site exists to share it
      // with.
      resetCode = Blockly.BBasic.subroutines[MUSIC_PLAY_RESET_NAME] ?
        `gosub ${MUSIC_PLAY_RESET_NAME}${Blockly.BBasic.bankJumpSuffix(
            Blockly.BBasic.getCurrentBank(), Blockly.BBasic.getSubroutineBank(MUSIC_PLAY_RESET_NAME))}\n` :
        buildMusicPlayResetBody(Blockly, music.songs[0], music);
    } else if (isIdMode(block)) {
      // A genuine runtime value (see its  comment in blocks/music.js) -
      // written into a shared scratch var (bB subroutines don't take
      // parameters) before gosub-ing into the shared if-chain dispatch (see
      // MUSIC_PLAY_BY_ID_NAME) that resolves it to one specific song.
      const idExpr = Blockly.BBasic.valueToCode(block, 'SONG_ID', Blockly.BBasic.ORDER_NONE) || '0';
      const argVar = MUSIC_PLAY_BY_ID_ARG;
      const suffix = Blockly.BBasic.bankJumpSuffix(
          Blockly.BBasic.getCurrentBank(), Blockly.BBasic.getSubroutineBank(MUSIC_PLAY_BY_ID_NAME));
      resetCode = `${argVar} = ${idExpr}\ngosub ${MUSIC_PLAY_BY_ID_NAME}${suffix}\n`;
    } else {
      // Fixed dropdown - which song this SPECIFIC block starts is already
      // known at compile time, so it gosubs straight into that song's
      // reset subroutine, no runtime dispatch needed. Falls back to the
      // first included song if the dropdown's  value doesn't match any
      // (a stale/unsnapped value - see subroutine_call's  identical
      // fallback for a stale subroutine name).
      const chosenId = `${block.getFieldValue('SONG')}`;
      const song = music.songs.find((s) => `${s.songId}` === chosenId) || music.songs[0];
      const name = musicPlaySongResetName(song.songIndex);
      const suffix = Blockly.BBasic.bankJumpSuffix(
          Blockly.BBasic.getCurrentBank(), Blockly.BBasic.getSubroutineBank(name));
      resetCode = `gosub ${name}${suffix}\n`;
    }

    return resetCode +
      `${flagsVar}{${musicPlayingBit}} = 1\n` +
      `${flagsVar}{${musicLoopBit}} = ${loop}\n` +
      `${flagsVar}{${musicJustStoppedBit}} = 0\n` +
      // A (re)start always begins unpaused, even if the previous song was
      // paused when this ran - otherwise the freshly (re)started song would
      // silently never advance a single frame until some later, unrelated
      // Unpause block happened to run.
      `${flagsVar}{${musicPausedBit}} = 0\n`;
  };
  Blockly.BBasic.forBlock['music_play_song'] = generatePlaySong;

  // Whether the NAMED song is the one currently playing - musicPlayingBit
  // alone (see musicFlagsVarName's  comment) can't answer that on its
  // once a project has more than one song, since it just means "some
  // song is playing," not which one. On a single-song project there's only
  // ever one possible song for it to mean, so this is just musicPlayingBit
  // directly - same "nothing to distinguish" shortcut music_song_stopped_by_
  // id's  generator already takes. Otherwise ANDed with a comparison
  // against musicSongIndexVarName - set by every song's  reset
  // subroutine (see its  comment) and left untouched by Stop/Pause, so it
  // still correctly names the last song actually played even after that
  // song stops (musicPlayingBit alone rules that stale case out). A stale
  // dropdown (song deleted, or never actually included - e.g. only ever
  // referenced here, never by an actual "Play song" block) has no runtime
  // songIndex to compare against at all, so it permanently reads false,
  // same leniency generateMusicEventCheck's "target is null" case uses
  // elsewhere in this file.
  Blockly.BBasic.forBlock['music_song_playing'] = function(block) {
    if (isIdMode(block)) return songPlayingById(block);
    const music = Blockly.BBasic.projectMusic;
    if (!music) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const playingBit = `${resolveVar(musicFlagsVarName())}{${musicPlayingBit}}`;
    if (music.songs.length <= 1) return [playingBit, Blockly.BBasic.ORDER_ATOMIC];
    const songId = Number(block.getFieldValue('SONG'));
    const target = music.songs.find((s) => `${s.songId}` === `${songId}`);
    if (!target) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const songIndexVar = resolveVar(musicSongIndexVarName());
    return [`${playingBit} && ${songIndexVar} = ${target.songIndex}`, Blockly.BBasic.ORDER_LOGICAL_AND];
  };

  // Same check as music_song_playing above, but the target song is a
  // runtime VALUE (a variable or computed expression), not a fixed
  // dropdown - there's no single compile-time songIndex to compare
  // musicSongIndexVarName() against directly. Dispatches the other way
  // instead, same shape music_song_stopped_by_id (by ID) already uses for the
  // identical problem: for whichever song musicSongIndexVarName() says is
  // CURRENTLY LOADED, compares THAT song's  real id against the runtime
  // value.
  //
  // Unlike music_song_stopped_by_id (by ID) (an event-watch STATEMENT, free to
  // "goto" straight into an if-chain), this is a plain VALUE block - a
  // value block can't inject a preceding "goto" (same
  // constraint data_get_bit (by ID)'s  dynamic path hits, see its comment
  // in generators/bbasic/data.js), so the dispatch instead builds its
  // result into a var across several ordinary "if...then" lines, newline-
  // joined ahead of that var's  name as the real value - same preamble
  // convention background_get_pixel/data_get_bit (by ID) already use, which
  // controls_if already knows how to hoist in front of an "if". Reuses
  // functionCallDiscardVarName's  scratch var (see musicSongPlayingByNumberUsed's
  // comment in generators/bbasic.js) rather than a dedicated one - same
  // "written and immediately consumed on the very next few lines, never
  // held across anything else" lifetime as every other use of that var.
  const songPlayingById = function(block) {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const playingBit = `${resolveVar(musicFlagsVarName())}{${musicPlayingBit}}`;
    if (music.songs.length <= 1) return [playingBit, Blockly.BBasic.ORDER_ATOMIC];
    if (!block.getInputTargetBlock('SONG_ID')) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const targetId = Blockly.BBasic.valueToCode(block, 'SONG_ID', Blockly.BBasic.ORDER_NONE) || '0';
    const songIndexVar = resolveVar(musicSongIndexVarName());
    // functionCallDiscardVarName now routes through reserveDevVarRW
    // (generators/bbasic.js's  init()) - every occurrence below except
    // the very last (the bare value this whole expression evaluates to)
    // is a plain "resultVar = ..." write; only that trailing reference is
    // a read.
    const resultPair = Blockly.BBasic.superchipRwPairs[functionCallDiscardVarName()];
    const dispatch = music.songs.map((song) =>
      `if ${songIndexVar} = ${song.songIndex} then if ${targetId} = ${song.songId} then ${resultPair.write} = 1`);
    const lines = [
      `${resultPair.write} = 0`,
      ...dispatch,
      `if !${playingBit} then ${resultPair.write} = 0`,
      resultPair.read,
    ];
    return [lines.join('\n'), Blockly.BBasic.ORDER_ATOMIC];
  };

  Blockly.BBasic.forBlock['music_stop_song'] = function() {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return 'rem Song not found\n';
    const flagsVar = resolveVar(musicFlagsVarName());
    const muteLines = Object.keys(music.channelPages).map((channel) =>
      `AUDV${channel} = 0\n${musicHasActiveBit(music, channel) ? `${flagsVar}{${musicChannelActiveBit(channel)}} = 0\n` : ''}` +
      musicStopTimerLine(music, channel, resolveVar)).join('');
    // Also clears paused - same reasoning as generatePlaySong's  reset:
    // a later Play shouldn't inherit a stale paused state from before Stop.
    return muteLines + `${flagsVar}{${musicPlayingBit}} = 0\n${flagsVar}{${musicPausedBit}} = 0\n`;
  };

  // Just the one shared bit - see musicPausedBit's  comment and
  // generateMusicChecks below, which does the actual freezing/thawing by
  // checking it. No AUDV/index/timer touched here at all, unlike Stop -
  // that's the whole point, nothing about playback position is disturbed.
  Blockly.BBasic.forBlock['music_pause_song'] = function() {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return 'rem Song not found\n';
    return `${resolveVar(musicFlagsVarName())}{${musicPausedBit}} = 1\n`;
  };

  Blockly.BBasic.forBlock['music_unpause_song'] = function() {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return 'rem Song not found\n';
    return `${resolveVar(musicFlagsVarName())}{${musicPausedBit}} = 0\n`;
  };

  // Fires the connected blocks once, the moment generateMusicChecks below
  // sets the shared flags byte's justStopped bit (a non-looping song
  // reaching its  natural end) - same one-shot-flag shape as
  // event_run_once in generators/bbasic/event.js, except the flag is set
  // elsewhere rather than by this block itself, and gets cleared here so it
  // only fires once per stop rather than every frame after. Shared by both
  // music_song_stopped and music_song_stopped_by_id below - identical
  // behavior, the latter just also carries a SONG dropdown for readability
  // (see its  comment in blocks/music.js for why it's a separate block
  // rather than an added field on this one). Used directly for the plain
  // music_song_stopped block (fires for ANY song), and as the fallback for
  // music_song_stopped_by_id (by name and by ID) on a single-song project (see their
  // comments below) - nothing to filter by there either way.
  const generateSongStopped = (block) => {
    const music = Blockly.BBasic.projectMusic;
    const code = Blockly.BBasic.statementToCode(block, 'DO').trim();
    if (!music) return '';
    const blockNumber = Blockly.BBasic.blockNumbers.next();
    const labelEnd = `_music_stopped_${blockNumber}_end`;
    const flagBit = `${resolveVar(musicFlagsVarName())}{${musicJustStoppedBit}}`;
    return '\n' +
    [
      `if !${flagBit} then goto ${labelEnd}`,
      `${flagBit} = 0`,
      code,
      `@ ${labelEnd}`,
    ].join('\n') +
    '\n';
  };
  Blockly.BBasic.forBlock['music_song_stopped'] = generateSongStopped;

  // Filters generateSongStopped's  shared flag by WHICH song actually
  // stopped (see musicJustStoppedSongVarName's  comment) - previously
  // shared generateSongStopped verbatim with every OTHER song-stopped
  // block, firing for whichever song happened to stop regardless of this
  // one's  SONG dropdown, a real reported bug. Target is known at
  // COMPILE time here (a fixed dropdown), so this only needs one constant
  // comparison, unlike music_song_stopped_by_id (by ID) below.
  Blockly.BBasic.forBlock['music_song_stopped_by_id'] = function(block) {
    if (isIdMode(block)) return songStoppedById(block);
    const music = Blockly.BBasic.projectMusic;
    if (!music) return '';
    // Nothing to filter by on a single-song project - there's only ever
    // one possible song to have stopped, same reasoning as
    // musicJustStoppedSongVarName's  multiSong reservation gate.
    if (music.songs.length <= 1) return generateSongStopped(block);
    const songId = Number(block.getFieldValue('SONG'));
    const target = music.songs.find((s) => `${s.songId}` === `${songId}`);
    // A stale dropdown (song deleted, or never actually included by
    // resolveProjectMusic - e.g. nothing ever plays it) has no runtime
    // songIndex to match against at all - permanently no-ops, same leniency
    // generateMusicEventCheck's "target is null" case already uses
    // elsewhere in this file.
    if (!target) return '';
    const code = Blockly.BBasic.statementToCode(block, 'DO').trim();
    const blockNumber = Blockly.BBasic.blockNumbers.next();
    const labelEnd = `_music_stopped_${blockNumber}_end`;
    const flagBit = `${resolveVar(musicFlagsVarName())}{${musicJustStoppedBit}}`;
    return '\n' +
    [
      `if !${flagBit} then goto ${labelEnd}`,
      // Deliberately does NOT clear flagBit when the song doesn't match -
      // some OTHER watch (a different song's  by-id/by-number block, or
      // a plain music_song_stopped) may still need to see it fire this same
      // frame. musicJustStoppedSongVarName always reflects the MOST RECENT
      // stop (updated alongside flagBit itself in generateMusicChecks) - a
      // genuinely stale, never-consumed flag can only go on to match a
      // LATER, real stop of THIS SAME target song; it can never spuriously
      // read as a match for the wrong reason.
      `if ${resolveVar(musicJustStoppedSongVarName())} <> ${target.songIndex} then goto ${labelEnd}`,
      `${flagBit} = 0`,
      code,
      `@ ${labelEnd}`,
    ].join('\n') +
    '\n';
  };

  // Same filtering as music_song_stopped_by_id above, but the target song
  // is a runtime VALUE (a variable or computed expression), not a fixed
  // dropdown - there's no single compile-time songIndex to compare
  // musicJustStoppedSongVarName() against directly. Dispatches the other
  // way instead: for whichever song musicJustStoppedSongVarName() says
  // just stopped, compares THAT song's  real id against the runtime
  // value - the same "if songIndexVar = N then check id N" shape
  // buildMusicPlayByIdBody already uses for the opposite (id -> index)
  // direction, and the same "if A then if B then C" nested-single-line-if
  // batari Basic syntax already used elsewhere (e.g. real bB reference code:
  // "if joy0left then if player0x > 1 then gosub move_left").
  const songStoppedById = function(block) {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return '';
    if (music.songs.length <= 1) return generateSongStopped(block);
    // Same ORDER_NONE as music_play_song (by ID)'s  identical SONG_ID
    // field, for the same reason - this substitutes into a plain "if X = Y"
    // comparison here rather than an assignment, but needs the same loose
    // precedence either way.
    const targetId = Blockly.BBasic.valueToCode(block, 'SONG_ID', Blockly.BBasic.ORDER_NONE) || '0';
    const code = Blockly.BBasic.statementToCode(block, 'DO').trim();
    const blockNumber = Blockly.BBasic.blockNumbers.next();
    const labelEnd = `_music_stopped_${blockNumber}_end`;
    const labelMatch = `_music_stopped_${blockNumber}_match`;
    const flagBit = `${resolveVar(musicFlagsVarName())}{${musicJustStoppedBit}}`;
    const songVar = resolveVar(musicJustStoppedSongVarName());
    const dispatch = music.songs.map((song) =>
      `if ${songVar} = ${song.songIndex} then if ${targetId} = ${song.songId} then goto ${labelMatch}`);
    return '\n' +
    [
      `if !${flagBit} then goto ${labelEnd}`,
      ...dispatch,
      // No song matched (including the "flag stale/never consumed by
      // anyone" case) - same "leave flagBit alone" reasoning as
      // music_song_stopped_by_id above, so any other watch still gets its
      // chance to see it.
      `goto ${labelEnd}`,
      `@ ${labelMatch}`,
      `${flagBit} = 0`,
      code,
      `@ ${labelEnd}`,
    ].join('\n') +
    '\n';
  };

  // Same one-shot check-and-clear shape as generateSongStopped above (the
  // flag itself is set elsewhere - see resolveMusicEventFlags'  comment
  // and generateMusicChecks' chipFinishedSetLines), just
  // reusable across both music_sequence_chip_finished (general.varName/bit)
  // and music_sequence_chip_finished_by_id (one pair's  varName/bit) -
  // target is null whenever this specific block instance's  flag was
  // never actually reserved (no matching block found by the pre-scan, a
  // stale song/chip id, or - for the general block - simply no music at
  // all), in which case this permanently no-ops rather than emitting a
  // check against a bit that doesn't exist.
  // Shared by every one-shot music event block (sequence-chip-finished AND
  // note-played-by-instrument alike, now that both draw from the same
  // pooled flag-bit assignment - see resolveMusicEventFlags) - the flag
  // itself is set elsewhere (chipFinishedSetLines/notePlayedSetLines in
  // generateMusicChecks), this just checks-and-clears it, label-prefixed
  // per call site (labelPrefix) purely so two different block TYPES'
  // generated labels can never collide with each other. target is null
  // whenever this specific watch was never actually resolved (no matching
  // block found by the pre-scan, a stale song/chip/instrument id, or -
  // for the general chip-finished block - simply no music at all), in
  // which case this permanently no-ops rather than checking a bit that
  // doesn't exist.
  const generateMusicEventCheck = (block, target, labelPrefix) => {
    const code = Blockly.BBasic.statementToCode(block, 'DO').trim();
    if (!target) return '';
    const blockNumber = Blockly.BBasic.blockNumbers.next();
    const labelEnd = `_${labelPrefix}_${blockNumber}_end`;
    const flagBit = `${resolveVar(target.varName)}{${target.bit}}`;
    return '\n' +
    [
      `if !${flagBit} then goto ${labelEnd}`,
      `${flagBit} = 0`,
      code,
      `@ ${labelEnd}`,
    ].join('\n') +
    '\n';
  };
  Blockly.BBasic.forBlock['music_sequence_chip_finished'] = function(block) {
    const flags = Blockly.BBasic.musicEventFlags;
    return generateMusicEventCheck(block, flags && flags.general, 'chipfin');
  };
  Blockly.BBasic.forBlock['music_sequence_chip_finished_by_id'] = function(block) {
    const flags = Blockly.BBasic.musicEventFlags;
    const songId = Number(block.getFieldValue('SONG'));
    const chipId = Number(block.getFieldValue('CHIP_ID'));
    const pair = flags && flags.pairs.get(`${songId}:${chipId}`);
    return generateMusicEventCheck(block, pair, 'chipfin');
  };
  Blockly.BBasic.forBlock['music_sequence_chip_finished_current_song'] = function(block) {
    const flags = Blockly.BBasic.musicEventFlags;
    const chipId = Number(block.getFieldValue('CHIP_ID'));
    const entry = flags && flags.byChipId.get(chipId);
    return generateMusicEventCheck(block, entry, 'chipfin');
  };
  // Whether seqPosVar exists for ANY channel at all - reserveMusicDevVars'
  // gate (see its "multiSeq" local there), duplicated here rather than
  // read back off it, since these two live "is playing" checks are the only
  // other place that needs to know before ever resolving a seqPosVar name -
  // referencing an unreserved dev var name would leak the raw canonical
  // string straight into the assembly (the exact "Unknown Mnemonic" failure
  // resolveMusicEventFlags'  comment on "!!music" already documents for
  // a different var).
  const musicSeqPosVarExists = (music) => music.songs.length > 1 || music.songs[0].totalSteps > 1;
  // The test that a channel is at a place of its list: its position variable, or (packed, see musicPosLayout) its position bits masked
  // into temp1 first and compared with the place shifted up as they are.
  const positionTest = (music, channel, seqIndex) => {
    const layout = music.posLayout[channel];
    if (!layout.packed) return {pre: [], cond: `${resolveVar(musicSeqPosVarName(channel))} = ${seqIndex}`};
    return {pre: [`temp1 = ${resolveVar(musicPosVarName(channel))} & ${layout.seqMask}`], cond: `temp1 = ${seqIndex << layout.seqShift}`};
  };
  Blockly.BBasic.forBlock['music_sequence_chip_playing_by_id'] = function(block) {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const songId = Number(block.getFieldValue('SONG'));
    const chipId = Number(block.getFieldValue('CHIP_ID'));
    const rawSong = findSongById(songId);
    const seqIndex = chipIdToSeqIndex(rawSong, chipId);
    // music.songs[].songId is a string (see resolveProjectMusic's "id"
    // source, always string-converted) - coerced comparison, same
    // convention findSongById itself already uses, rather than a strict
    // === that would never match against Number(songId).
    const resolvedSong = seqIndex !== -1 && music.songs.find((s) => `${s.songId}` === `${songId}`);
    if (!resolvedSong) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const playingBit = `${resolveVar(musicFlagsVarName())}{${musicPlayingBit}}`;
    const songCheck = music.songs.length > 1 ?
      `${playingBit} && ${resolveVar(musicSongIndexVarName())} = ${resolvedSong.songIndex}` : playingBit;
    // A song with only one sequence position ever (totalSteps <= 1) has no
    // seqPosVar reserved for it at all (see reserveMusicDevVars) - its
    // single chip (already confirmed to exist above, or seqIndex would be
    // -1) is "playing" for the song's entire runtime, so the song-level
    // check alone is already the whole answer.
    if (!musicSeqPosVarExists(music)) return [songCheck, Blockly.BBasic.ORDER_LOGICAL_AND];
    const place = clipPlace(resolvedSong, rawSong, chipId);
    if (!place) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const test = positionTest(music, place.channel, place.seqIndex);
    if (!test.pre.length) return [`${songCheck} && ${test.cond}`, Blockly.BBasic.ORDER_LOGICAL_AND];
    // (Packed: built into the scratch variable, as music_sequence_chip_playing_current_song does.)
    const result = Blockly.BBasic.superchipRwPairs[functionCallDiscardVarName()];
    return [[
      `${result.write} = 0`,
      ...test.pre,
      `if ${test.cond} then ${result.write} = 1`,
      ...(music.songs.length > 1 ? [`if ${resolveVar(musicSongIndexVarName())} <> ${resolvedSong.songIndex} then ${result.write} = 0`] : []),
      `if !${playingBit} then ${result.write} = 0`,
      result.read,
    ].join('\n'), Blockly.BBasic.ORDER_ATOMIC];
  };
  Blockly.BBasic.forBlock['music_sequence_chip_playing_current_song'] = function(block) {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const chipId = Number(block.getFieldValue('CHIP_ID'));
    const occurrences = music.songs
        .map((resolvedSong) => ({resolvedSong, place: clipPlace(resolvedSong, findSongById(resolvedSong.songId), chipId)}))
        .filter(({place}) => place);
    if (!occurrences.length) return ['0', Blockly.BBasic.ORDER_ATOMIC];
    const playingBit = `${resolveVar(musicFlagsVarName())}{${musicPlayingBit}}`;
    if (!musicSeqPosVarExists(music)) {
      // Only reachable with a single song whose only sequence position
      // is this chip (already confirmed above) - same reasoning as
      // music_sequence_chip_playing_by_id's  identical early-out.
      return [playingBit, Blockly.BBasic.ORDER_ATOMIC];
    }
    // Same "build into a scratch var across several plain ifs" shape
    // music_song_playing (by ID) already uses - a value block can't
    // inject a preceding "goto" of its  to dispatch across several
    // songs the way an event-watch STATEMENT (music_sequence_chip_finished_
    // current_song) can.
    const songIndexVar = music.songs.length > 1 ? resolveVar(musicSongIndexVarName()) : null;
    const resultPair = Blockly.BBasic.superchipRwPairs[functionCallDiscardVarName()];
    const dispatch = occurrences.flatMap(({resolvedSong, place}) => {
      const test = positionTest(music, place.channel, place.seqIndex);
      const songGuard = songIndexVar ? `if ${songIndexVar} = ${resolvedSong.songIndex} then ` : '';
      return [...test.pre, `${songGuard}if ${test.cond} then ${resultPair.write} = 1`];
    });
    const lines = [
      `${resultPair.write} = 0`,
      ...dispatch,
      `if !${playingBit} then ${resultPair.write} = 0`,
      resultPair.read,
    ];
    return [lines.join('\n'), Blockly.BBasic.ORDER_ATOMIC];
  };
  Blockly.BBasic.forBlock['music_note_played'] = function(block) {
    const flags = Blockly.BBasic.musicEventFlags;
    const target = flags && flags.notePlayed.get(`${block.getFieldValue(isIdMode(block) ? 'INSTRUMENT_ID' : 'INSTRUMENT')}`);
    return generateMusicEventCheck(block, target, 'noteplayed');
  };

  // Data tables holding each used channel's AUDV/AUDC/AUDF/duration event
  // stream - spliced alongside generatedDataTables in bbasic.bb.hbs (a "data"
  // block is a read-only ROM table, not executable code, so it has to live in
  // the file's  never-fallen-into trailing section).
  // Labels each generated music data table with the same explanation this
  // file's  comments already give the JS side, for anyone reading the
  // Generated Code tab directly - purely a "rem" comment line ahead of each
  // "data" block, no effect on the compiled ROM.
  const songLabel = (songId) => {
    const song = findSongById(songId);
    return song && song.name ? song.name : `Song ${songId}`;
  };

  Blockly.BBasic.generateMusicDataTables = function() {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return '';
    // Configuration.vue's "Show detailed comments" toggle (default off) -
    // same flag generators/bbasic.js's  dev-var "; description" comments
    // read, applied here to every data table's  explanatory "rem" line
    // too, not just variables.
    const configurationStorage = useConfigurationStorage();
    const config = (configurationStorage && configurationStorage.value) || {};
    const showComments = config.showVariableComments ?? false;
    const tableComment = (text) => showComments ? ` rem ${text}\n` : '';
    const eventTables = Object.entries(music.channelPages).map(([channel, pages]) => pages.map((bytes, page) => {
      const rows = chunk(bytes, 16).map((row) => '  ' + row.join(', '));
      const pageNote = pages.length > 1 ? `, page ${page}` : '';
      // Every page belongs to exactly one song (see channelPageSongIds'
      // comment) - falls back to no song mention at all if that mapping is
      // somehow missing for this page, rather than a misleading guess.
      const songId = (music.channelPageSongIds && music.channelPageSongIds[channel] || [])[page];
      const songNote = songId != null ? ` for ${songLabel(songId)}` : '';
      return tableComment(`Channel ${channel}${songNote} note data${pageNote} (pitch with flags, duration per note - ` +
        `instrument changes are interleaved as their 2-byte markers, see the instrument tables below)`) +
        ` data ${musicDataTableName(channel, page)}\n${rows.join('\n')}\nend`;
    }).join('\n\n')).join('\n\n');
    // See musicInstrumentTableName's  comment: one line for each distinct set of what the notes of an instrument have in common (see
    // instrumentSetOf), in the index order of the sets. Empty (all the tables left out) for a project with no audible notes anywhere.
    const sets = music.instrumentSets || [];
    const anyArpeggio = Object.values(music.channelHasArpeggio || {}).some(Boolean);
    const instrumentTableOf = (name, comment, values) => tableComment(comment) +
      ` data ${name}\n${chunk(values, 16).map((row) => '  ' + row.join(', ')).join('\n')}\nend`;
    const instrumentTable = sets.length ? [
      instrumentTableOf(musicInstrumentTableName(), 'Instrument tables: AUDC|arpeggioSpeed<<4 of each instrument line - ' +
        'indexed by an INSTRUMENT_CHANGE_SENTINEL marker in the note data above', sets.map((set) => set.byte)),
      instrumentTableOf(musicInstrumentVolumeTableName(), 'Volume of each instrument line', sets.map((set) => set.volume)),
      ...(music.hasWatch ? [instrumentTableOf(musicInstrumentWatchTableName(),
          'The "note played" watch index of each instrument line, shifted up 4 bits', sets.map((set) => set.watch))] : []),
      ...(Object.values(music.channelHasFixedNotes || {}).some(Boolean) ? [instrumentTableOf(musicInstrumentPitchTableName(),
          'The pitch of the hits of each instrument line (255: the notes have their pitch stored)', sets.map((set) => set.fixed))] : []),
      ...(anyArpeggio ? [
        instrumentTableOf(musicInstrumentArpSpeedTableName(), 'Arpeggio speed (bits 0-3) and range (bits 4-6) of each instrument line',
            sets.map((set) => set.speedRange)),
        instrumentTableOf(musicInstrumentArpIntervalTableName(), 'Arpeggio interval of each instrument line, shifted up 5 bits',
            sets.map((set) => set.interval)),
        instrumentTableOf(musicArpStartTableName(), 'Where the phases of each arpeggio range start in the phase table',
            ARPEGGIO_PHASE_SEQUENCES.map((_, range) => ARPEGGIO_PHASE_SEQUENCES.slice(0, range).reduce((sum, sequence) => sum + sequence.length, 0))),
        instrumentTableOf(musicArpLengthTableName(), 'How many phases each arpeggio range has', ARPEGGIO_PHASE_SEQUENCES.map((sequence) => sequence.length)),
        instrumentTableOf(musicArpTokenTableName(), 'The phases of every arpeggio range: base or base minus the interval (bit 0), an octave up (bit 1) or down (bit 2)',
            ARPEGGIO_PHASE_SEQUENCES.flat().map(arpTokenByte)),
      ] : []),
    ].join('\n\n') : '';
    // One small lookup table per channel - see generateMusicChecks'
    // loop-reset for the one place these are ever read. Single-song project:
    // only generated for a song with any real repetition at all (totalSteps,
    // not sequenceLength - see buildMusicPlayResetBody's  comment on why
    // those two differ now that a single GROUP can itself repeat more than
    // once), reproducing the exact table name/behavior a project with only
    // one song has always had. Multi-song project: EVERY included song gets
    // its  table (see musicSeqTableName/buildMusicPlaySongResetBody's
    // comments for why every song needs one once there's more than one to
    // dispatch between, even a trivial one-entry table for a song with only
    // one pattern).
    //
    // A parallel repeat-count table (musicSeqRepeatTableName) rides along
    // once per SONG (not once per channel - see its  comment on why the
    // packed byte it stores doesn't need to vary by channel), one row per
    // GROUP, whenever music.hasRepeats - a project with no repeated
    // patterns anywhere never generates this second table at all.
    // (Only for the channels with their code: the channels of the shared player have its tables of the lists, see buildSharedPlayer. The
    // repeat table of channels 0 and 1, or of every channel without the second one, and the second, of channels 2 and 3.)
    const playedByChannel = Object.keys(music.channelPages).filter((channel) => !(music.shared && music.shared.channels.includes(channel)));
    const repeatsA = playedByChannel.some((channel) => !music.repeatTablesB || Number(channel) < 2);
    const repeatsB = playedByChannel.some((channel) => Number(channel) >= 2);
    let seqTables;
    if (music.songs.length === 1) {
      const song = music.songs[0];
      if (song.totalSteps > 1) {
        const pageTables = playedByChannel.map((channel) => {
          const rows = chunk(song.sequenceStartPage[channel], 16).map((row) => '  ' + row.join(', '));
          return tableComment(`Channel ${channel} sequence order (which note-data page plays at each step)`) +
            ` data ${musicSeqTableName(channel)}\n${rows.join('\n')}\nend`;
        }).join('\n\n');
        const repeatTable = music.hasRepeats && repeatsA ? (() => {
          const repeatRows = chunk(song.sequenceRepeatPacked, 16).map((row) => '  ' + row.join(', '));
          return '\n\n' + tableComment('Repeat count per sequence step (channel 0 low nibble, channel 1 high nibble)') +
            ` data ${musicSeqRepeatTableName()}\n${repeatRows.join('\n')}\nend`;
        })() : '';
        seqTables = pageTables + repeatTable;
      } else {
        seqTables = '';
      }
    } else if (music.combinedSeqTables) {
      // Prototype: one combined table per channel (every song's
      // sequenceStartPage[channel] concatenated in songIndex order) plus one
      // shared offset table, instead of a whole separate table per song -
      // see musicSongSeqOffsetTableName's  comment for why this replaces
      // generateMusicChecks' old O(songs) if-chain dispatch with a single
      // indexed read.
      const offsetRows = chunk(music.songSeqOffset, 16).map((row) => '  ' + row.join(', '));
      const offsetTable = tableComment('Each song\'s starting offset into the combined sequence tables below') +
        ` data ${musicSongSeqOffsetTableName()}\n${offsetRows.join('\n')}\nend`;
      const pageTables = playedByChannel.map((channel) => {
        const combined = music.songs.flatMap((song) => song.sequenceStartPage[channel]);
        const rows = chunk(combined, 16).map((row) => '  ' + row.join(', '));
        return tableComment(`Channel ${channel} sequence order for every song combined (see the offset table above ` +
          `for where each song's slice starts)`) + ` data ${musicCombinedSeqTableName(channel)}\n` +
          `${rows.join('\n')}\nend`;
      }).join('\n\n');
      const repeatTable = music.hasRepeats && repeatsA ? (() => {
        const combined = music.songs.flatMap((song) => song.sequenceRepeatPacked);
        const repeatRows = chunk(combined, 16).map((row) => '  ' + row.join(', '));
        return '\n\n' + tableComment(`Repeat count per sequence step for every song combined (channel 0 low nibble, ` +
          `channel 1 high nibble)`) + ` data ${musicCombinedSeqRepeatTableName()}\n${repeatRows.join('\n')}\nend`;
      })() : '';
      seqTables = offsetTable + '\n\n' + pageTables + repeatTable;
    } else {
      // A song with only one sequence position ever (totalSteps <= 1) gets
      // no table here at all - buildPageResetLines/the repeat-lookup
      // dispatch (both in generateMusicChecks) substitute a plain literal
      // for that one song instead of reading one back (see their
      // matching comments), same "why store a whole table for a single,
      // already-known byte" reasoning the single-song branch above already
      // applies via its  totalSteps > 1 check.
      seqTables = music.songs.filter((song) => song.totalSteps > 1).map((song) => {
        const label = songLabel(song.songId);
        const pageTables = playedByChannel.map((channel) => {
          const rows = chunk(song.sequenceStartPage[channel], 16).map((row) => '  ' + row.join(', '));
          return tableComment(`${label}: channel ${channel} sequence order (which note-data page plays at each step)`) +
            ` data ${musicSeqTableName(channel, song.songIndex)}\n${rows.join('\n')}\nend`;
        }).join('\n\n');
        const repeatTable = music.hasRepeats && repeatsA ? (() => {
          const repeatRows = chunk(song.sequenceRepeatPacked, 16).map((row) => '  ' + row.join(', '));
          return '\n\n' + tableComment(`${label}: repeat count per sequence step (channel 0 low nibble, channel 1 high ` +
            `nibble)`) + ` data ${musicSeqRepeatTableName(song.songIndex)}\n${repeatRows.join('\n')}\nend`;
        })() : '';
        return pageTables + repeatTable;
      }).join('\n\n');
    }
    // Combined attack+decay+sustain+release frame length per registered
    // envelope config (shared with one-shot Sound Effects - see
    // registerEnvelopeConfig in soundfx.js), indexed by an
    // ENVELOPE_CHANGE_SENTINEL marker's  runtime byte (see
    // buildEnvelopeMarkerSubroutine below). Generated HERE - as part of
    // musicEngine's  relocatable payload - rather than alongside
    // _envelope{n} (see buildEnvelopeDataTables in soundfx.js, itself now
    // folded into generateEnvelopeChecks' separate relocatable payload,
    // wrapRelocatableGraphics('soundfxEnvelopeChecks', ...) - the two units
    // can land in DIFFERENT banks from each other, so each has to carry its
    // copy of whatever data its  code reads): this table is read by
    // musicEngine's  code specifically, which can get relocated
    // independently, so it has to travel WITH that code instead (see
    // resumeRead's  comment just below on this exact class of bug - a
    // table and the code reading it must always share a bank, with no tag
    // needed when they do).
    // The second repeat tables, of channels 2 and 3, with the same layout as the first (see sequenceRepeatPackedB), and with songs whose
    // channels' lists differ in length, each channel's table of its list's length in every song (see seqLenPerChannel).
    const extraTables = [];
    if (music.repeatTablesB && music.hasRepeats && repeatsB) {
      const repeatsB = (song) => song.sequenceRepeatPackedB || song.sequenceRepeatPacked;
      const comment = 'Repeat count per sequence step (channel 2 low nibble, channel 3 high nibble)';
      if (music.songs.length === 1) {
        if (music.songs[0].totalSteps > 1) extraTables.push(instrumentTableOf(repeatTableB(musicSeqRepeatTableName()), comment, repeatsB(music.songs[0])));
      } else if (music.combinedSeqTables) {
        extraTables.push(instrumentTableOf(repeatTableB(musicCombinedSeqRepeatTableName()), comment, music.songs.flatMap(repeatsB)));
      } else {
        music.songs.filter((song) => song.totalSteps > 1).forEach((song) =>
          extraTables.push(instrumentTableOf(repeatTableB(musicSeqRepeatTableName(song.songIndex)), comment, repeatsB(song))));
      }
    }
    if (music.seqLenPerChannel && music.songs.length > 1) {
      playedByChannel.forEach((channel) => extraTables.push(instrumentTableOf(musicSeqLenTableName(channel),
          `Channel ${channel}: the number of entries of its list in each song`,
          music.songs.map((song) => Math.max(1, song.sequenceLengths[channel] ?? song.sequenceLength)))));
    }
    if (extraTables.length) seqTables = [seqTables, ...extraTables].filter(Boolean).join('\n\n');
    // (No channel with its code: not the song offsets either.)
    if (!playedByChannel.length) seqTables = '';
    const anyChannelHasEnvelope = Object.values(music.channelHasEnvelope || {}).some(Boolean);
    const envelopeAdLenTable = anyChannelHasEnvelope ? (() => {
      const configs = getEnvelopeConfigs();
      const rows = chunk(configs.map((config) => (envelopeFlatOn() ? envelopeStartPosition(config) : config.envelopeLength)), 16)
          .map((row) => '  ' + row.join(', '));
      return tableComment('Attack+decay+sustain+release frame length per envelope config, indexed by an ' +
        'ENVELOPE_CHANGE_SENTINEL marker\'s byte - see buildEnvelopeMarkerSubroutine') +
        ` data _envelopeAdLen\n${rows.join('\n')}\nend`;
    })() : '';
    return [eventTables, instrumentTable, seqTables, envelopeAdLenTable].filter(Boolean).join('\n\n');
  };

  // Spliced into commongamelogic (see bbasic.bb.hbs), the same per-frame slot
  // as generateEnvelopeChecks: decrements each used channel's timer, and on
  // reaching 0, reads the next 4-byte event. If the peeked AUDV byte is
  // LOOP_SENTINEL (end of the song's data), either loops back to index 0
  // (musicLoop set) or mutes the channel and marks the song stopped
  // (musicLoop clear - see music_song_stopped). Everything is gated behind
  // musicPlaying so a stopped song's channels stay silent and untouched
  // until the next music_play_song. Goto-based rather than "if X then A : B"
  // for the same reason as generateEnvelopeChecks - "if ... then" only
  // conditions the single statement right after "then".
  //
  // A channel with any enveloped note (see musicChannelHasEnvelope) reads
  // the ENVELOPE_BIT off the duration byte it just read (see eventsToBytes)
  // - there is no separate envelopeConfigIndex byte packed into the fixed
  // 3-byte record itself (see eventsToPages'  comment on why one was
  // tried there and reverted). Instead, each note's  config index (it
  // can change note-to-note, since it depends on this note's  peak
  // volume, not just its instrument - see eventsToPages) travels via a
  // dedicated ENVELOPE_CHANGE_SENTINEL marker, applied at fetch time by
  // buildEnvelopeMarkerSubroutine (see channelBody below) - the actual
  // per-frame Attack/Decay/Release application happens in
  // generateEnvelopeChecks (soundfx.js), shared with one-shot Sound
  // Effects rather than duplicated here.
  // A channel with any arpeggiating note (see musicChannelHasArpeggio) masks
  // its spare bits off the AUDC/AUDF/duration bytes it just read (see
  // eventsToBytes) at fetch time: the AUDC nibble becomes arpSpeedVar (0 =
  // no arpeggio), the duration bits 6-4 become arpRangeVar (an index into
  // ARPEGGIO_PHASE_SEQUENCES), and the AUDF spare bits (this note's
  // arpeggio interval) are used once to derive 6 pitch variants - base
  // (B), base+interval (A), and each of those one octave up (UB/UA, halved)
  // and one octave down (DB/DA, doubled) - stored so the per-frame apply
  // step below never has to recompute them. arpCounterPhaseVar (counter and
  // phase packed into one shared byte - see musicArpCounterPhaseVarName's
  // comment) resets on every fetch so a new note's arpeggio always
  // starts clean (in phase, full counter) rather than inheriting where the
  // previous note's cycle left off. Then, every frame (not just on a fetch)
  // that arpSpeedVar is nonzero, the counter ticks down and advances phase
  // once it reaches zero (refilling from arpSpeedVar, wrapping back to phase
  // 0 once past arpRangeVar's  sequence length), and AUDF is set to whichever
  // of the 6 precomputed variants that range/phase combination calls for -
  // same "compute once at fetch time, apply every frame" shape as fade.
  // Builds the bB lines for "read tables[pageVar][index] into temp1" -
  // dispatches to the right physical table based on which page is
  // currently active, since bB can't index a table by a computed/variable
  // table name. A single-page channel (the common case) skips the dispatch
  // chain entirely and reads directly, at zero extra cost. Never advances
  // indexVar itself - callers do that separately once they've decided
  // whether this read was a peek or a real consume.
  // A multi-page channel's  page-select dispatch chain (4 lines per page
  // beyond the first) used to be inlined FRESH at every single call site
  // below - and there were up to 9 of them per channel (durationRead,
  // audcRead [since removed - see eventsToPages'  comment], audfRead,
  // the loop-reset peek, 3x resumeRead via buildPageDispatchSubroutine's
  // 3 offsets, the main peek, and the final read) - confirmed as the
  // single largest contributor to
  // musicEngine's  compiled size on a real project (its per-channel
  // dispatch measured over 22KB of source, more than 4x its data tables'
  // size), and the direct cause of a real "Origin Reverse-indexed"
  // build failure once a project's musicEngine payload genuinely didn't fit
  // in its  reserved bank even with EVERY other relocatable unit already
  // evicted elsewhere. Factored into ONE physical copy per channel instead,
  // reached via gosub from every call site rather than re-expanded inline
  // each time - the exact same dispatch logic, just paid for once per
  // channel instead of up to 9 times. Only actually built (see
  // buildPageDispatchSubroutine below) when tables.length > 1 - a
  // single-page channel's  pagedReadLines call stays exactly as
  // lightweight (and inline) as it always was, since there's no dispatch to
  // share in the first place.
  const pageDispatchLabel = (channel) => `_musicpr${channel}_dispatch`;
  // The return that ends one of the player's subroutines (the page reads, the instrument and envelope markers): marked as generateSubroutineBody in
  // generators/bbasic.js marks one, so narrowSubroutineReturns (return-kind.js) makes it a return thisbank (an rts: 1 byte and 6 cycles, not 11 bytes
  // and 19 cycles) when every call is a gosub in its bank, as the player's calls are.
  const subroutineReturn = (name) => [` return ${SUBROUTINE_END_MARK} ${name}`, subroutineEndLabel(name)];
  // Also leaves temp2 holding the NEXT byte after temp1's  index (table[
  // index+1]) - a cheap, bounded addition (2 lines per page, not a
  // duplicated chain) that lets a caller reading two always-consecutive
  // bytes (see audfAndDurationReadPlain below - AUDF immediately followed by
  // duration in every note record) skip a second full gosub/page-compare
  // chain walk entirely, just reading temp2 instead. Harmless for every
  // other caller, which already ignores temp2 - the extra read is discarded,
  // never a page/table boundary hazard (ROM continues sequentially past any
  // table's  last byte either way, so index+1 always resolves to SOME
  // real byte, just an unused one on a single-byte peek).
  // temp1 and temp2 are the bytes of a table at the index and the one after it: as asm that is 13 bytes where the bB statements are
  // about 22.
  const readPairAsm = (table, indexExpr) => [
    ' asm',
    `       ldx ${indexExpr}`,
    `       lda ${table},x`,
    '       sta temp1',
    '       inx',
    `       lda ${table},x`,
    '       sta temp2',
    'end',
  ];
  // table[index] into a target, as asm (the index can be a Superchip read variable).
  const tableLookupAsm = (table, indexVar, target) => [' asm', `       ldx ${indexVar}`, `       lda ${table},x`, `       sta ${target}`, 'end'];
  // (pageLines put the page in pageVar first: a packed channel's page is the low bits of its byte, see musicPosLayout.)
  const buildPageDispatchSubroutine = (channel, tables, pageVar, pageLines = []) => {
    if (tables.length <= 1) return null;
    const doneLabel = `_musicpr${channel}_done`;
    const lines = [pageDispatchLabel(channel), ...pageLines];
    tables.forEach((table, page) => {
      const isLast = page === tables.length - 1;
      if (!isLast) {
        const nextLabel = `_musicpr${channel}_p${page + 1}`;
        lines.push(` if ${pageVar} <> ${page} then goto ${nextLabel}`);
        lines.push(...readPairAsm(table, 'temp1'));
        lines.push(` goto ${doneLabel}`);
        lines.push(nextLabel);
      } else {
        lines.push(...readPairAsm(table, 'temp1'));
      }
    });
    lines.push(doneLabel);
    lines.push(...subroutineReturn(pageDispatchLabel(channel)));
    return lines.join('\n');
  };
  // indexExpr is read into temp1 first (skipped when it's already temp1
  // itself - resumeRead's  call already computes its offset read
  // straight into temp1, see its  comment) so the shared subroutine
  // always has exactly one calling convention (read temp1, page-select off
  // pageVar, leave the result in temp1) regardless of which named dev var
  // (or temp1 itself) a given call site's  index actually lives in.
  // Single-page channels mirror buildPageDispatchSubroutine's  temp2
  // convention here too (see its comment) - table[indexExpr+1], read into
  // temp2 alongside temp1, so audfAndDurationReadPlain doesn't need a
  // separate code path for single- vs multi-page channels.
  const pagedReadLines = (tables, pageVar, indexExpr, channel) => {
    if (tables.length === 1) {
      return readPairAsm(tables[0], indexExpr);
    }
    return [
      ...(indexExpr === 'temp1' ? [] : [` temp1 = ${indexExpr}`]),
      ` gosub ${pageDispatchLabel(channel)}`,
    ];
  };

  Blockly.BBasic.generateMusicChecks = function() {
    const music = Blockly.BBasic.projectMusic;
    if (!music) return '';
    const flagsVar = resolveVar(musicFlagsVarName());
    const playingBit = `${flagsVar}{${musicPlayingBit}}`;
    const loopBit = `${flagsVar}{${musicLoopBit}}`;
    const justStoppedBit = `${flagsVar}{${musicJustStoppedBit}}`;
    const allChannels = Object.keys(music.channelPages);
    // Resolved once upfront so each channel's  stop branch can check
    // every OTHER channel's active bit too (see the finishCheck below) -
    // the shared playing/justStopped bits only get cleared/set once every
    // channel has independently reached its  end, not just the first
    // one to.
    const activeBitByChannel = Object.fromEntries(allChannels.map((channel) => [channel, musicHasActiveBit(music, channel) ?
      `${flagsVar}{${musicChannelActiveBit(channel)}}` : resolveVar(musicTimerVarName(channel))]));
    // A single song's  sequence.length is the same for every channel
    // (it's a property of the whole song, not of any one channel's
    // data) - see musicSeqPosVarName's  comment for why this only matters
    // at all once there's more than one position to actually move between.
    // Once the project has more than one SONG, the exact same "more than one
    // position to track" problem also covers "more than one song's
    // position to track" - both reuse the identical seqPos/Seq-table
    // dispatch machinery below (see buildMusicPlaySongResetBody's
    // comment), so multiSong alone is enough to force it on, even for a
    // project where every individual song only has one pattern.
    const multiSong = music.songs.length > 1;
    const singleSong = multiSong ? null : music.songs[0];
    // totalSteps (real repeats included), not sequenceLength (now a GROUP
    // count - see resolveProjectMusic) - a single-group song that still
    // repeats its  one pattern several times needs position/repeat
    // tracking exactly as much as a song with several distinct groups does.
    const multiSeq = multiSong || singleSong.totalSteps > 1;
    // The wrap check below compares against a literal constant for a single
    // song (exactly as before - that number never changes at runtime), or
    // the shared musicSeqLenVarName dev var once more than one song can set
    // it to something different.
    const seqLenExpr = multiSong ? resolveVar(musicSeqLenVarName()) : `${singleSong.sequenceLength}`;
    const songIndexVar = multiSong ? resolveVar(musicSongIndexVarName()) : null;
    // Every watched instrument's "set my flag if temp1's  packed
    // nibble is my index" line (see resolveNotePlayedInstruments for the
    // index, resolveMusicEventFlags for the flag bit), scoped to just THIS
    // channel (see notePlayedChannelsById's  comment in
    // resolveProjectMusic) - an
    // instrument only ever assigned to tracks on channel 0 gets no
    // comparison at all generated into channel 1's  dispatch, since
    // channel 1 could never fetch a note packing that index anyway. Unlike
    // chipFinishedSetLines below, there's no song/sequence-position
    // dependency here, only channel - so this is a plain filter, not a
    // dispatch chain.
    //
    // Masks + compares against the nibble still in its original
    // position ((temp1 & $F0) = index*16) instead of dividing temp1 down
    // to a plain 0-14 value first (an earlier version of this did
    // "temp2 = temp1 / 16" then "if temp2 = index") - a masked compare
    // needs no division at all, avoiding pulling in the shared div_mul.asm
    // routine just for this (see seqRepeatVar's  identical "&"/"|"
    // nibble-masking above, which likewise never needs it, unlike an
    // actual "/16" division). index*16 is computed here at COMPILE time
    // (index is a fixed per-watch constant), so this is one plain masked
    // byte compare per watched instrument, no runtime multiply either.
    const notePlayedInstruments = Blockly.BBasic.notePlayedInstruments || new Map();
    const notePlayedFlags = (Blockly.BBasic.musicEventFlags && Blockly.BBasic.musicEventFlags.notePlayed) ||
      new Map();
    const notePlayedSetLinesForChannel = (channel, instrumentVar) => {
      const checks = [...notePlayedInstruments.entries()]
          .filter(([id]) => (music.notePlayedChannelsById.get(id) || new Set()).has(Number(channel)))
          .map(([id, index]) => {
            const target = notePlayedFlags.get(id);
            if (!target) return null;
            return ` if temp2 = ${index * 16} then ${resolveVar(target.varName)}{${target.bit}} = 1`;
          })
          .filter(Boolean);
      // temp2 = temp1 & $F0 masked ONCE here rather than as part of each
      // check's  comparison (a real, if modest, waste with 2+ watched
      // instruments sharing a channel - each extra check used to re-load
      // temp1 and re-AND $F0 from scratch just to immediately CMP it) - temp1
      // itself has to stay untouched either way (see this array's  call
      // site's comment: audfRead reuses it right after), and temp2 is free
      // here (whatever it held before is about to be overwritten by the very
      // next real table read regardless).
      return checks.length ? [...tableLookupAsm(musicInstrumentWatchTableName(), instrumentVar, 'temp2'), ...checks] : [];
    };
    // (What the players see of this compile: see music-channel-player.js and music-shared-player.js.)
    const playerContext = {Blockly, music, resolveVar, resolveRW, flagsVar, playingBit, loopBit, justStoppedBit, allChannels,
      activeBitByChannel, multiSong, singleSong, multiSeq, seqLenExpr, songIndexVar, notePlayedInstruments, notePlayedFlags,
      notePlayedSetLinesForChannel, isChipChannel, pageDispatchLabel, subroutineReturn, tableLookupAsm, buildPageDispatchSubroutine,
      pagedReadLines};
    const perChannelChecks = buildChannelPlayers(playerContext);
    const sharedPlayer = music.shared ? buildSharedPlayer(playerContext) : null;

    const perChannelChecksBody = [...perChannelChecks.map(({body}) => body), ...(sharedPlayer ? [sharedPlayer.body] : [])].filter(Boolean).join('\n\n');
    // Every channel's  page-dispatch subroutine (see
    // buildPageDispatchSubroutine's  comment for why this exists at all)
    // - null for a single-page channel, which never builds one. Placed
    // after the normal per-frame fall-through body (same reasoning as the
    // data tables just below: reached only via gosub, never meant to run on
    // its  every frame) but before the data tables themselves, so the
    // SAME "goto dataSkipLabel" already skipping over the data tables skips
    // over these too - no second skip/goto pair needed.
    const pageDispatchSubroutines = [...perChannelChecks.map(({subroutine}) => subroutine), ...(sharedPlayer ? [sharedPlayer.subroutine] : [])]
        .filter(Boolean).join('\n\n');

    // This whole per-channel dispatch (especially with Arpeggio, which
    // can each add a substantial amount of code per channel) is spliced
    // straight into commongamelogic (see bbasic.bb.hbs) - a plain gosub'd
    // subroutine that's ALWAYS in bank 1, unlike events/backgrounds/
    // animations, which the auto-relocation system (see rom.js's
    // pickRelocationCandidate) can already move to any other bank once bank
    // 1 fills up. Wrapping it as its  relocatable unit (wrapRelocatableMusic
    // - the same entry/return-label redirect mechanism wrapRelocatableGraphics
    // uses for a background or animation, just kept in its  separate pool/
    // config key so a bank reserved for music - see rom.js's
    // musicReservedBank - never has to share space with graphics) makes this
    // movable too, without needing a whole separate relocation mechanism of
    // its. Its data tables (music.channelPages' raw
    // bytes) travel along in the SAME payload rather than staying in the
    // fixed, bank-1-only "Data tables" section - a data table can only be
    // read correctly from the same bank it's declared in (see
    // trackDataTableBank's  comment), and this is the only place they're
    // ever read from, so there's no need to duplicate them per-bank the way
    // a Data-tab table shared across several relocated events does.
    //
    // The data table can't just follow the checks directly, though - unlike
    // the checks (meant to run every frame, falling through into whatever
    // comes after once every channel's  early-exit has been checked), a
    // "data" block is raw bytes, not code: falling through into it would
    // have the CPU start executing table data as instructions. An explicit
    // jump skips over it, landing on a label placed right after - taken
    // every single frame this runs (not just when a table is actually
    // read), but that's a handful of cycles, not a real cost.
    // The tables go where nothing runs into them (after the goto below), so they are written as assembly bytes: a bB data statement puts a
    // jmp around its table (3 bytes and 3 cycles each, every frame for the ones on the way). bB reads them by name the same way.
    const dataTables = this.generateMusicDataTables().replace(/^ data (\S+)\n((?: {2}.*\n)*?)end$/gm,
        (match, name, rows) => ` asm\n${name}\n${rows.replace(/^ {2}/gm, ' .byte ')}end`);
    const dataSkipLabel = '_music_update_data_skip';
    // Same banner style as the fixed section headers in bbasic.bb.hbs (e.g.
    // "Code generated by VCS Game Maker.") - added at the user's
    // explicit request, crediting the Music tab/engine's  author.
    const banner = [
      ' rem **************************************************************************',
      ' rem Music engine by AbstractPolygon - https://abstractpolygon.com/',
      ' rem **************************************************************************',
    ].join('\n');
    // The page-dispatch subroutines (see pageDispatchSubroutines'
    // comment) are gosub'd, never fallen into, so they need the exact same
    // "goto past this, land on a label right after" protection the data
    // tables already need for their, different reason (raw bytes, not
    // code) - reusing dataSkipLabel for both rather than a second skip/goto
    // pair. Needed whenever EITHER exists, not just when dataTables does -
    // a project with at least one multi-page channel but (hypothetically)
    // no data tables would otherwise leave its  subroutines completely
    // unprotected, exposed to plain fall-through execution as if they were
    // ordinary per-frame code.
    const skippable = [pageDispatchSubroutines, dataTables].filter(Boolean).join('\n\n');
    const body = skippable ?
      [perChannelChecksBody, ` goto ${dataSkipLabel}`, skippable, dataSkipLabel].join('\n\n') :
      perChannelChecksBody;
    const payload = `${banner}\n\n${body}`;
    return this.wrapRelocatableMusic('musicEngine', payload);
  };
};
