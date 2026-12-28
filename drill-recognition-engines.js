/* Swahili drill — recognition engine config. Core logic lives in
 * drill-recognition-engines-core.js, loaded immediately after this file. */
window.DRILL_REC_CONFIG = {
  store: 'swahiliDrillRec.v1',
  whisperModel: 'onnx-community/whisper-base',
  whisperLang: 'swahili',
  sttLang: 'sw',
  speechLang: 'sw-KE',
  engineOptions: [
    ['browser', 'Browser  (use Chrome for Swahili)'],
    ['whisper', 'On-device Whisper  (any browser)'],
    ['elevenlabs', 'ElevenLabs Scribe  (uses your Voice key)'],
    ['cloud', 'Cloud  (OpenAI gpt-4o-transcribe)']
  ],
  strings: {
    sayAnswer: 'Say answer',
    micReady: 'Mic: ready',
    micTranscribing: 'Mic: transcribing',
    noSpeech: 'No speech detected.',
    noVoice: 'No voice response was detected.',
    tryAgain: 'Press again to try, or type your answer.',
    recognitionLabel: 'Recognition:',
    openaiPlaceholder: 'OpenAI API key (sk-...)'
  }
};
