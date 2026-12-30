/* Shared Claude helpers for the four language drills.
 * Loaded after the drill inline script. The Anthropic key never reaches this file.
 * If the Netlify function is missing, capped, or fails, rule-based grading continues. */
(function (root) {
  'use strict';

  var ENDPOINT = '/.netlify/functions/ai';
  var PREF = 'drillAi.v1';
  var MAX_TURNS = 4;

  function langFromPath(path) {
    var p = String(path || '');
    if (p.indexOf('spanish-speech-drill') >= 0) return 'es';
    if (p.indexOf('japanese-speech-drill') >= 0) return 'ja';
    if (p.indexOf('swahili-speech-drill') >= 0) return 'sw';
    return 'en';
  }

  var STRINGS = {
    es: {
      unavailable: 'La ayuda de IA no está disponible.',
      checking: 'Revisando con IA…',
      accepted: 'Aceptada por IA.',
      explain: 'Explicación',
      speakExplain: 'Oír explicación',
      fresh: 'Frase nueva',
      freshFail: 'No se pudo crear una frase nueva. Se usa el banco.',
      converse: 'Conversar',
      converseEnd: 'Terminar',
      converseSpeak: 'Hablar',
      converseHint: 'Conversación corta. Habla y pulsa Terminar cuando quieras.',
      aiOn: 'Usar ayuda de IA',
      freshOn: 'Generar frases nuevas al pasar',
      speakOn: 'Leer explicaciones en voz alta',
      settings: 'Ayuda de IA'
    },
    en: {
      unavailable: 'AI help is unavailable.',
      checking: 'Checking with AI…',
      accepted: 'Accepted by AI.',
      explain: 'Explanation',
      speakExplain: 'Hear explanation',
      fresh: 'Fresh sentence',
      freshFail: 'Could not make a new sentence. Using the built-in bank.',
      converse: 'Conversation',
      converseEnd: 'End',
      converseSpeak: 'Speak',
      converseHint: 'Short conversation. Speak, then press End when you want to stop.',
      aiOn: 'Use AI help',
      freshOn: 'Generate fresh sentences on Next',
      speakOn: 'Speak explanations aloud',
      settings: 'AI help'
    }
  };
  STRINGS.ja = STRINGS.en;
  STRINGS.sw = STRINGS.en;

  function t(lang, key) {
    var pack = STRINGS[lang] || STRINGS.en;
    return pack[key] || STRINGS.en[key] || key;
  }

  function clip(s, n) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  }

  function shouldUseAi(state) {
    return !!(state && state.available && state.enabled);
  }

  function fallbackGrade(ruleResult) {
    return {
      correcto: !!(ruleResult && ruleResult.correcto),
      aiAccepted: false,
      fallback: true,
      notas: (ruleResult && ruleResult.notas) || []
    };
  }

  function validateGeneratedItem(item, analizarFn) {
    if (!item || typeof item !== 'object') return null;
    var verbo = clip(item.verbo, 40);
    var contexto = clip(item.contexto, 180);
    var respuesta = clip(item.respuesta, 180);
    var pista = clip(item.pista, 180);
    if (!verbo || !contexto || !respuesta || !pista) return null;
    if (!Array.isArray(item.grupos) || !item.grupos.length) return null;
    var grupos = [];
    for (var i = 0; i < item.grupos.length; i++) {
      var g = item.grupos[i];
      if (!Array.isArray(g) || !g.length) return null;
      var row = [];
      for (var j = 0; j < g.length; j++) {
        var tok = clip(g[j], 40);
        if (tok) row.push(tok);
      }
      if (!row.length) return null;
      grupos.push(row);
    }
    var out = { verbo: verbo, contexto: contexto, respuesta: respuesta, pista: pista, grupos: grupos };
    if (typeof analizarFn === 'function') {
      try {
        var res = analizarFn(respuesta, out);
        if (!res || !res.correcto) return null;
      } catch (e) { return null; }
    }
    return out;
  }

  function pickBankFallback(bank, verb, tense, extraer) {
    var list = Array.isArray(bank) ? bank : [];
    var same = list.filter(function (it) {
      if (!it) return false;
      var tns = typeof extraer === 'function' ? extraer(it.id) : '';
      return (!verb || it.verbo === verb) && (!tense || tns === tense);
    });
    var pool = same.length ? same : list;
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function conversationDone(turn, maxTurns) {
    return (turn || 0) >= (maxTurns || MAX_TURNS);
  }

  var api = {
    ENDPOINT: ENDPOINT,
    MAX_TURNS: MAX_TURNS,
    langFromPath: langFromPath,
    t: t,
    shouldUseAi: shouldUseAi,
    fallbackGrade: fallbackGrade,
    validateGeneratedItem: validateGeneratedItem,
    pickBankFallback: pickBankFallback,
    conversationDone: conversationDone
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DrillAI = api;

  if (typeof document === 'undefined') return;
  if (typeof revisar !== 'function' || typeof analizar !== 'function' || typeof $ !== 'function') return;

  var lang = langFromPath(location.pathname);
  var state = {
    available: false,
    enabled: true,
    fresh: false,
    speak: true,
    reason: 'missing_key'
  };
  try {
    var saved = JSON.parse(localStorage.getItem(PREF) || '{}');
    if (saved.enabled === false) state.enabled = false;
    if (saved.fresh === true) state.fresh = true;
    if (saved.speak === false) state.speak = false;
  } catch (e) {}

  function savePrefs() {
    try {
      localStorage.setItem(PREF, JSON.stringify({
        enabled: state.enabled, fresh: state.fresh, speak: state.speak
      }));
    } catch (e) {}
  }

  function post(payload) {
    return fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        data = data || {};
        data._status = res.status;
        data._ok = res.ok;
        return data;
      });
    });
  }

  function markUnavailable(reason) {
    state.available = false;
    state.reason = reason || 'unavailable';
    paintStatus();
  }

  function promptOf(item) {
    if (!item) return '';
    return clip([item.verbo, item.contexto, item.pista].filter(Boolean).join('. '), 280);
  }

  function bank() {
    try { if (typeof actividades !== 'undefined') return actividades; } catch (e) {}
    try { if (typeof exercises !== 'undefined') return exercises; } catch (e) {}
    return [];
  }

  function tenseOf(item) {
    try {
      if (item && typeof extraerTiempo === 'function') return extraerTiempo(item.id);
    } catch (e) {}
    return '';
  }

  function showItem(item, label) {
    actual = item;
    var tense = tenseOf(item);
    var names = (typeof TENSE_NAMES !== 'undefined') ? TENSE_NAMES : {};
    var es = lang === 'es';
    $('estadoPill').textContent = label || (es ? 'Estado: nuevo' : 'Status: new');
    $('verboLine').textContent = (es ? 'Verbo: ' : 'Verb: ') + item.verbo;
    $('tenseLabel').textContent = names[tense] || tense;
    var def = '';
    try {
      if (typeof definiciones !== 'undefined') def = definiciones[item.verbo] || '';
      else if (typeof definitions !== 'undefined') def = definitions[item.verbo] || '';
    } catch (e) {}
    if ($('definicionLine')) $('definicionLine').textContent = def;
    $('contextoLine').textContent = (es ? 'Contexto: ' : 'Context: ') + item.contexto;
    $('pistaLine').textContent = (es ? 'Pista: ' : 'Hint: ') + item.pista;
    $('transcripcionBox').textContent = es ? 'Todavía no hay respuesta.' : 'No response yet.';
    try { ultimaTranscripcion = ''; } catch (e) {}
    $('feedbackBox').textContent = es
      ? 'Pulsa “Decir respuesta” cuando estés listo para hablar, o escribe tu respuesta.'
      : 'Press “Say answer” when you are ready to speak, or type your answer.';
  }

  var statusEl = document.createElement('div');
  statusEl.id = 'aiStatus';
  statusEl.className = 'mini';
  statusEl.style.marginTop = '.4rem';

  var explainBox = document.createElement('div');
  explainBox.id = 'aiExplain';
  explainBox.style.cssText = 'display:none;margin-top:.6rem;padding:.7rem;border-radius:var(--radius-md);background:var(--color-surface-2);';

  var tools = document.createElement('div');
  tools.className = 'ai-tools';
  tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.6rem 0;';

  var freshBtn = document.createElement('button');
  freshBtn.type = 'button';
  freshBtn.className = 'btn';
  freshBtn.id = 'aiFreshBtn';
  freshBtn.textContent = t(lang, 'fresh');

  var convBtn = document.createElement('button');
  convBtn.type = 'button';
  convBtn.className = 'btn';
  convBtn.id = 'aiConverseBtn';
  convBtn.textContent = t(lang, 'converse');

  var convEndBtn = document.createElement('button');
  convEndBtn.type = 'button';
  convEndBtn.className = 'btn';
  convEndBtn.id = 'aiConverseEndBtn';
  convEndBtn.textContent = t(lang, 'converseEnd');
  convEndBtn.style.display = 'none';

  tools.appendChild(freshBtn);
  tools.appendChild(convBtn);
  tools.appendChild(convEndBtn);

  var anchor = document.querySelector('.actions-primary') || $('decirBtn');
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(tools, anchor.nextSibling);
    tools.parentNode.insertBefore(statusEl, tools.nextSibling);
  }
  var feedback = $('feedbackBox');
  if (feedback && feedback.parentNode) feedback.parentNode.insertBefore(explainBox, feedback.nextSibling);

  function paintStatus() {
    if (!statusEl) return;
    if (!state.available) {
      statusEl.textContent = t(lang, 'unavailable');
    } else if (!state.enabled) {
      statusEl.textContent = lang === 'es' ? 'Ayuda de IA: apagada.' : 'AI help: off.';
    } else {
      statusEl.textContent = lang === 'es' ? 'Ayuda de IA: lista.' : 'AI help: ready.';
    }
    freshBtn.disabled = !shouldUseAi(state);
    convBtn.disabled = !shouldUseAi(state);
  }

  function addSettings() {
    var modal = $('settingsModal');
    if (!modal) return;
    var box = modal.querySelector('div');
    if (!box || $('aiEnabledCheck')) return;
    var wrap = document.createElement('div');
    wrap.style.margin = '0 0 1rem';
    wrap.innerHTML =
      '<div style="font-size:var(--text-sm);font-weight:600;margin-bottom:.4rem;">' + t(lang, 'settings') + '</div>' +
      '<label style="display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem;cursor:pointer;"><input id="aiEnabledCheck" type="checkbox"> <span style="font-size:var(--text-sm);">' + t(lang, 'aiOn') + '</span></label>' +
      '<label style="display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem;cursor:pointer;"><input id="aiFreshCheck" type="checkbox"> <span style="font-size:var(--text-sm);">' + t(lang, 'freshOn') + '</span></label>' +
      '<label style="display:flex;align-items:center;gap:.5rem;cursor:pointer;"><input id="aiSpeakCheck" type="checkbox"> <span style="font-size:var(--text-sm);">' + t(lang, 'speakOn') + '</span></label>';
    var actions = box.querySelector('div:last-child');
    box.insertBefore(wrap, actions);
    var saveBtn = $('settingsSaveBtn');
    var openBtn = $('settingsBtn');
    if (openBtn) {
      openBtn.addEventListener('click', function () {
        $('aiEnabledCheck').checked = state.enabled && state.available;
        $('aiEnabledCheck').disabled = !state.available;
        $('aiFreshCheck').checked = state.fresh;
        $('aiSpeakCheck').checked = state.speak;
      });
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        if ($('aiEnabledCheck')) state.enabled = !!$('aiEnabledCheck').checked;
        if ($('aiFreshCheck')) state.fresh = !!$('aiFreshCheck').checked;
        if ($('aiSpeakCheck')) state.speak = !!$('aiSpeakCheck').checked;
        savePrefs();
        paintStatus();
      });
    }
  }

  function showExplain(text) {
    explainBox.style.display = '';
    explainBox.innerHTML = '';
    var title = document.createElement('strong');
    title.textContent = t(lang, 'explain');
    var p = document.createElement('div');
    p.textContent = text;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn';
    btn.style.marginTop = '.4rem';
    btn.textContent = t(lang, 'speakExplain');
    btn.addEventListener('click', function () {
      if (typeof hablar === 'function') hablar(text, null, { rate: 0.75 });
    });
    explainBox.appendChild(title);
    explainBox.appendChild(p);
    explainBox.appendChild(btn);
    if (state.speak && typeof hablar === 'function') hablar(text, null, { rate: 0.75 });
  }

  function hideExplain() {
    explainBox.style.display = 'none';
    explainBox.innerHTML = '';
  }

  var origAnalizar = analizar;
  var aiAccept = false;
  analizar = function (usuario, item) {
    var res = origAnalizar(usuario, item);
    if (!res.correcto && aiAccept) {
      return {
        correcto: true,
        notas: [t(lang, 'accepted')],
        faltan: [],
        aciertos: res.total || 0,
        total: res.total || 0
      };
    }
    return res;
  };

  var origRevisar = revisar;
  var grading = false;
  revisar = function (usuario) {
    if (conv.active) {
      handleConversationAnswer(usuario);
      return;
    }
    hideExplain();
    if (!shouldUseAi(state) || grading) {
      origRevisar(usuario);
      if (!state.available && state.enabled) paintStatus();
      return;
    }
    var item = actual;
    var rule = origAnalizar(usuario, item);
    if (rule.correcto) {
      origRevisar(usuario);
      return;
    }
    grading = true;
    $('feedbackBox').textContent = t(lang, 'checking');
    post({
      action: 'grade',
      language: lang,
      prompt: promptOf(item),
      answer: clip(usuario, 220),
      modelAnswer: clip(item && item.respuesta, 220)
    }).then(function (data) {
      grading = false;
      if (!data._ok || data.available === false) {
        markUnavailable(data.reason);
        origRevisar(usuario);
        return;
      }
      if (data.accept) {
        aiAccept = true;
        origRevisar(usuario);
        aiAccept = false;
        try {
          var last = registro[registro.length - 1];
          if (last) last.aiAccepted = true;
          if (typeof pintarRegistro === 'function') pintarRegistro();
          if (typeof saveProgress === 'function') saveProgress();
        } catch (e) {}
        $('feedbackBox').innerHTML = '<span class="ok">' + t(lang, 'accepted') + '</span> ' + (item.respuesta || '');
        return;
      }
      origRevisar(usuario);
      post({
        action: 'explain',
        language: lang,
        prompt: promptOf(item),
        answer: clip(usuario, 220),
        modelAnswer: clip(item && item.respuesta, 220)
      }).then(function (ex) {
        if (ex._ok && ex.text) showExplain(ex.text);
        else if (ex.available === false) markUnavailable(ex.reason);
      }).catch(function () { markUnavailable('upstream'); });
    }).catch(function () {
      grading = false;
      markUnavailable('upstream');
      origRevisar(usuario);
    });
  };

  function applyGenerated(item) {
    var tense = tenseOf(actual) || '';
    var verb = (actual && actual.verbo) || item.verbo;
    item.id = 'ai-' + String(verb).replace(/\s+/g, '') + '-' + tense + '-' + Date.now();
    showItem(item, lang === 'es' ? 'Estado: frase nueva' : 'Status: fresh');
  }

  function generateFresh() {
    if (!shouldUseAi(state) || !actual) {
      paintStatus();
      return Promise.resolve(null);
    }
    var verb = actual.verbo;
    var tense = tenseOf(actual);
    return post({
      action: 'generate',
      language: lang,
      verb: verb,
      tense: tense,
      prompt: promptOf(actual),
      modelAnswer: clip(actual.respuesta, 180)
    }).then(function (data) {
      if (!data._ok || data.available === false) {
        markUnavailable(data.reason);
        return null;
      }
      var item = validateGeneratedItem(data.item, origAnalizar);
      if (!item) return null;
      applyGenerated(item);
      return item;
    }).catch(function () {
      markUnavailable('upstream');
      return null;
    });
  }

  function fallbackBankItem() {
    var item = pickBankFallback(bank(), actual && actual.verbo, tenseOf(actual), typeof extraerTiempo === 'function' ? extraerTiempo : null);
    if (item) showItem(item);
    $('feedbackBox').textContent = t(lang, 'freshFail') + ' ' + t(lang, 'unavailable');
  }

  freshBtn.addEventListener('click', function () {
    generateFresh().then(function (item) {
      if (!item) fallbackBankItem();
    });
  });

  if (typeof elegir === 'function') {
    var origElegir = elegir;
    elegir = function () {
      hideExplain();
      if (state.fresh && shouldUseAi(state) && actual) {
        generateFresh().then(function (item) {
          if (!item) origElegir();
        });
        return;
      }
      origElegir();
    };
    // nextBtn captured the original elegir at bind time, so intercept in capture phase.
    var nextBtn = $('nextBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', function (e) {
        if (!(state.fresh && shouldUseAi(state) && actual)) return;
        e.stopImmediatePropagation();
        elegir();
      }, true);
    }
  }

  var conv = { active: false, turn: 0, history: [] };

  function setConvUi(on) {
    convEndBtn.style.display = on ? '' : 'none';
    convBtn.style.display = on ? 'none' : '';
    freshBtn.disabled = on || !shouldUseAi(state);
  }

  function startConversation() {
    if (!shouldUseAi(state)) { paintStatus(); return; }
    conv.active = true;
    conv.turn = 0;
    conv.history = [];
    setConvUi(true);
    $('feedbackBox').textContent = t(lang, 'converseHint');
    post({
      action: 'converse',
      language: lang,
      turn: 1,
      maxTurns: MAX_TURNS,
      history: [],
      answer: ''
    }).then(function (data) {
      if (!conv.active) return;
      if (!data._ok || !data.reply) {
        markUnavailable(data.reason);
        stopConversation(false);
        $('feedbackBox').textContent = t(lang, 'unavailable');
        return;
      }
      conv.history.push({ role: 'assistant', text: data.reply });
      $('transcripcionBox').textContent = data.reply;
      if (typeof hablar === 'function') hablar(data.reply);
    }).catch(function () {
      markUnavailable('upstream');
      stopConversation(false);
    });
  }

  function stopConversation(spoken) {
    conv.active = false;
    conv.turn = 0;
    conv.history = [];
    setConvUi(false);
    if (spoken && typeof hablar === 'function') {
      hablar(lang === 'es' ? 'Conversación terminada.' : 'Conversation ended.');
    }
  }

  function handleConversationAnswer(usuario) {
    if (!conv.active) return;
    var text = clip(usuario, 220);
    $('transcripcionBox').textContent = text || '';
    conv.history.push({ role: 'user', text: text });
    conv.turn += 1;
    post({
      action: 'converse',
      language: lang,
      turn: conv.turn,
      maxTurns: MAX_TURNS,
      history: conv.history.slice(0, -1),
      answer: text
    }).then(function (data) {
      if (!conv.active) return;
      if (!data._ok || !data.reply) {
        markUnavailable(data.reason);
        stopConversation(false);
        $('feedbackBox').textContent = t(lang, 'unavailable');
        return;
      }
      var line = data.reply;
      if (data.correction) line += ' (' + data.correction + ')';
      conv.history.push({ role: 'assistant', text: data.reply });
      $('feedbackBox').textContent = line;
      if (data.correction) showExplain(data.correction);
      if (typeof hablar === 'function') hablar(data.reply);
      if (conversationDone(conv.turn, MAX_TURNS)) stopConversation(true);
    }).catch(function () {
      markUnavailable('upstream');
      stopConversation(false);
    });
  }

  convBtn.addEventListener('click', startConversation);
  convEndBtn.addEventListener('click', function () { stopConversation(true); });

  addSettings();
  paintStatus();

  post({ action: 'status' }).then(function (data) {
    state.available = !!(data && data.available);
    state.reason = (data && data.reason) || (state.available ? null : 'unavailable');
    if (state.available && state.enabled !== false) {
      try {
        var saved = JSON.parse(localStorage.getItem(PREF) || '{}');
        if (saved.enabled !== false) state.enabled = true;
      } catch (e) { state.enabled = true; }
    }
    paintStatus();
  }).catch(function () {
    markUnavailable('unavailable');
  });
})(typeof window !== 'undefined' ? window : global);
