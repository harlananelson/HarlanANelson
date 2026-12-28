/* Japanese drill — recognition engine config. Core logic lives in
 * drill-recognition-engines-core.js, loaded immediately after this file. */
window.DRILL_REC_CONFIG = {
  store: 'japaneseDrillRec.v1',
  // whisper-small is more accurate on Japanese than -base for short verb utterances.
  whisperModel: 'onnx-community/whisper-small',
  whisperLang: 'japanese',
  sttLang: 'ja',
  speechLang: 'ja-JP',
  engineOptions: [
    ['browser', 'Browser  (use Chrome/Edge)'],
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
