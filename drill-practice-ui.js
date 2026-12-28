/* Shared typed-answer, retry, and accessibility helpers for the language drills.
 * Loaded after the drill inline script. Uses window.DRILL_UI_CONFIG for strings. */
(function () {
  'use strict';
  if (typeof revisar !== 'function' || typeof $ !== 'function') { return; }

  var cfg = window.DRILL_UI_CONFIG || {};
  var S = cfg.strings || {};
  function t(key, fallback) { return (S[key] != null) ? S[key] : fallback; }

  var feedback = $('feedbackBox');
  if (feedback) {
    feedback.setAttribute('aria-live', 'polite');
    feedback.setAttribute('aria-atomic', 'true');
    feedback.setAttribute('role', 'status');
  }

  var modal = $('settingsModal');
  if (modal) {
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', modal.getAttribute('aria-labelledby') || 'settingsTitle');
    var heading = modal.querySelector('h2');
    if (heading && !heading.id) { heading.id = 'settingsTitle'; }
  }

  function syncTensePressed() {
    document.querySelectorAll('#tenseFilter .tense-pill').forEach(function (pill) {
      pill.setAttribute('aria-pressed', pill.classList.contains('active') ? 'true' : 'false');
    });
  }
  document.querySelectorAll('#tenseFilter .tense-pill').forEach(function (pill) {
    pill.setAttribute('aria-pressed', pill.classList.contains('active') ? 'true' : 'false');
    pill.addEventListener('click', function () { setTimeout(syncTensePressed, 0); });
  });

  var decir = $('decirBtn');
  if (!decir || !decir.parentNode) { return; }

  var row = document.createElement('div');
  row.className = 'typed-answer';
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.6rem 0;';

  var input = document.createElement('input');
  input.type = 'text';
  input.id = 'typedAnswer';
  input.autocomplete = 'off';
  input.placeholder = t('typePlaceholder', 'Or type your answer');
  input.setAttribute('aria-label', t('typePlaceholder', 'Or type your answer'));
  input.style.cssText = 'flex:1;min-width:12rem;padding:.55rem .75rem;border:1px solid var(--color-border);border-radius:var(--radius-md);font:inherit;background:var(--color-bg);color:var(--color-text);';

  var checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.className = 'btn';
  checkBtn.id = 'typedCheckBtn';
  checkBtn.textContent = t('checkTyped', 'Check typed answer');

  var retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'btn';
  retryBtn.id = 'retryBtn';
  retryBtn.textContent = t('retry', 'Retry');
  retryBtn.style.display = 'none';

  function submitTyped() {
    var text = (input.value || '').trim();
    if (!text) { input.focus(); return; }
    if (typeof detenerReconocimiento === 'function') { detenerReconocimiento(); }
    revisar(text);
  }
  checkBtn.addEventListener('click', submitTyped);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submitTyped(); }
  });
  retryBtn.addEventListener('click', function () {
    retryBtn.style.display = 'none';
    input.value = '';
    if (feedback) { feedback.textContent = t('retryPrompt', 'Try the same exercise again. Speak or type your answer.'); }
    input.focus();
  });

  row.appendChild(input);
  row.appendChild(checkBtn);
  row.appendChild(retryBtn);
  decir.parentNode.parentNode.insertBefore(row, decir.parentNode.nextSibling);

  var origRevisar = revisar;
  revisar = function (usuario) {
    origRevisar(usuario);
    var last = (typeof registro !== 'undefined' && registro.length) ? registro[registro.length - 1] : null;
    if (last && !last.correcto) {
      retryBtn.style.display = '';
    } else {
      retryBtn.style.display = 'none';
      input.value = '';
    }
  };

  if (!reconocimiento) {
    if (feedback) {
      feedback.textContent = t('noMicTyped', 'Speech recognition is not available. Type your answer below.');
    }
    input.focus();
  }
})();
