// web/src/lib/voiceConfig.js
// =============================================================================
// The voices for hands-free cooking, all Australian.
// Cheffy's own voice is the one set for the agent in ElevenLabs, so changing it
// there changes it here. The others take its place for one conversation, which
// only works while "Voice" is on under the agent's Security > Overrides.
// Tom is from the Voice Library, which needs a paid ElevenLabs plan.
// =============================================================================

export const COOKING_VOICES = [
  {
    name: 'Cheffy',
    voice_id: '', // nothing is sent, so ElevenLabs uses the agent's own
    description: 'Warm & friendly',
  },
  {
    name: 'Tom',
    voice_id: 'DYkrAHD8iwork3YSUBbs',
    description: 'Easygoing & clear',
  },
  {
    name: 'Charlie',
    voice_id: 'IKne3meq5aSn9XLyUdCD',
    description: 'Deep & confident',
  },
];

export const DEFAULT_VOICE_ID = COOKING_VOICES[0].voice_id;
