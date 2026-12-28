/* Spanish drill — recognition engine config. Core logic lives in
 * drill-recognition-engines-core.js, loaded immediately after this file. */
window.DRILL_REC_CONFIG = {
  store: 'spanishDrillRec.v1',
  whisperModel: 'onnx-community/whisper-base',
  whisperLang: 'spanish',
  sttLang: 'es',
  speechLang: 'es-ES',
  engineOptions: [
    ['browser', 'Navegador  (usa Chrome/Edge)'],
    ['whisper', 'Whisper en el dispositivo  (cualquier navegador)'],
    ['elevenlabs', 'ElevenLabs Scribe  (usa tu clave de Voz)'],
    ['cloud', 'Nube  (OpenAI gpt-4o-transcribe)']
  ],
  strings: {
    sayAnswer: 'Decir respuesta',
    micReady: 'Micrófono: listo',
    micTranscribing: 'Micrófono: transcribiendo',
    noSpeech: 'No se detectó voz.',
    noVoice: 'No se detectó una respuesta por voz.',
    tryAgain: 'Pulsa de nuevo para intentarlo, o escribe tu respuesta.',
    noMicApi: 'Este navegador no puede acceder al micrófono.',
    micDenied: 'No se pudo acceder al micrófono: ',
    transcribing: 'Transcribiendo...',
    audioFail: 'Falló el procesamiento del audio.',
    whisperError: 'Error del motor de voz: ',
    whisperStartFail: 'No se pudo iniciar el motor de voz en el dispositivo.',
    loadingModel: 'Cargando modelo de voz (solo la primera vez)...',
    modelLoadFail: 'No se pudo cargar el modelo de voz: ',
    downloadingModel: 'Descargando modelo de voz... ',
    transcribeFail: 'Falló la transcripción: ',
    elServer: 'ElevenLabs (servidor): ',
    elFail: 'Falló la transcripción de ElevenLabs: ',
    badApi: 'Respuesta ilegible de la API de transcripción',
    needCloudKey: 'La transcripción en la nube necesita una clave de OpenAI — introdúcela en los ajustes de Reconocimiento.',
    cloudFail: 'Falló la transcripción en la nube: ',
    browserMissing: 'El reconocimiento del navegador no está disponible. Elige Whisper o escribe tu respuesta.',
    recognitionLabel: 'Reconocimiento:',
    openaiPlaceholder: 'Clave de OpenAI (sk-...)'
  }
};
