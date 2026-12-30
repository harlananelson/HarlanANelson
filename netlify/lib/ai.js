// Server-side Claude helper for the language drills.
// The Anthropic key stays in ANTHROPIC_API_KEY and is never returned to the
// browser, written to logs, or stored in the repo.

const guard = require('./guard');

const DEFAULT_MODEL = 'claude-haiku-5-5';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2026-10-21';
const LANGS = { es: 'Spanish', en: 'English', ja: 'Japanese', sw: 'Swahili' };
const ACTIONS = new Set(['status', 'grade', 'explain', 'generate', 'converse']);

// USD per million tokens. Haiku 5.5 rates from Anthropic pricing docs
// (prompts up to 100k tokens). Unknown models use a conservative ceiling.
const PRICE = {
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
  'claude-haiku-4-5': { in: 1.00, out: 5.00 },
  'claude-sonnet-5-6': { in: 2.00, out: 10.00 },
  'claude-sonnet-5-5': { in: 2.00, out: 10.00 },
  'claude-sonnet-5': { in: 2.00, out: 10.00 },
  'claude-opus-5-6': { in: 4.00, out: 20.00 },
};
const FALLBACK_PRICE = { in: 8.00, out: 40.00 };

function envStr(env, name, fallback) {
  const v = env && env[name];
  return (typeof v === 'string' && v.trim()) ? v.trim() : fallback;
}

function envInt(env, name, fallback) {
  const v = parseInt((env && env[name]) || '', 10);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

function modelId(env) {
  const id = envStr(env, 'AI_MODEL', DEFAULT_MODEL);
  return /^[a-z0-9._-]{3,80}$/i.test(id) ? id : DEFAULT_MODEL;
}

function maxTokensCap(env) {
  return Math.min(400, Math.max(32, envInt(env, 'AI_MAX_TOKENS', 256)));
}

function dailySpendCents(env) {
  return envInt(env, 'AI_DAILY_SPEND_CENTS', 50);
}

function priceFor(model) {
  return PRICE[model] || FALLBACK_PRICE;
}

// Cost in microdollars (1e-6 USD), rounded up.
function costMicrodollars(model, inputTokens, outputTokens) {
  const p = priceFor(model);
  const inn = Math.max(0, Number(inputTokens) || 0);
  const out = Math.max(0, Number(outputTokens) || 0);
  return Math.ceil(inn * p.in + out * p.out);
}

function worstCaseMicrodollars(model, maxTokens) {
  return costMicrodollars(model, 2500, maxTokens);
}

function clip(s, n) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
}

function parseLang(v) {
  return LANGS[v] ? v : '';
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : raw;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
}

function textFromMessage(data) {
  const blocks = (data && Array.isArray(data.content)) ? data.content : [];
  return blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text).join('\n').trim();
}

function spendKey(now = new Date()) {
  return `ai/spend/${now.toISOString().slice(0, 10)}`;
}

async function readSpend(store, now) {
  const v = await store.get(spendKey(now), { type: 'json' });
  return v && Number.isFinite(v.n) ? v.n : 0;
}

async function addSpend(store, micro, now) {
  const n = (await readSpend(store, now)) + Math.max(0, micro);
  await store.setJSON(spendKey(now), { n });
  return n;
}

function apiKey(env) {
  const k = env && env.ANTHROPIC_API_KEY;
  return (typeof k === 'string' && k.trim()) ? k.trim() : '';
}

function availability(env, spentMicro, now) {
  if (!apiKey(env)) return { available: false, reason: 'missing_key' };
  const cap = dailySpendCents(env) * 10000; // cents -> microdollars
  if (spentMicro >= cap) return { available: false, reason: 'cap' };
  return { available: true, reason: null, model: modelId(env) };
}

function buildPrompt(action, body) {
  const lang = LANGS[body.language];
  if (action === 'grade') {
    return {
      max: 80,
      system: 'You grade language-drill answers. Reply with JSON only: {"ok":true} or {"ok":false}.',
      user: `Language: ${lang}. Prompt: ${clip(body.prompt, 280)}. Model: ${clip(body.modelAnswer, 220)}. Answer: ${clip(body.answer, 220)}. Accept if the answer is a correct alternative with the right verb, tense, and person. Ignore minor transcription noise. Reject wrong tense, person, or meaning.`,
    };
  }
  if (action === 'explain') {
    return {
      max: 120,
      system: 'Explain a language-drill mistake in plain English. Reply with JSON only: {"text":"..."}. Keep it under 40 words.',
      user: `Language: ${lang}. Prompt: ${clip(body.prompt, 280)}. Model: ${clip(body.modelAnswer, 220)}. Answer: ${clip(body.answer, 220)}. Say what was wrong and give the correct form.`,
    };
  }
  if (action === 'generate') {
    return {
      max: 220,
      system: 'Create one short language-drill item. Reply with JSON only: {"verbo":"","contexto":"","respuesta":"","pista":"","grupos":[["..."]]}. Use the same exercise format as the prompt. Keep groups as key phrases the answer must contain.',
      user: `Language: ${lang}. Verb: ${clip(body.verb, 40)}. Tense: ${clip(body.tense, 40)}. Example prompt: ${clip(body.prompt, 220)}. Example answer: ${clip(body.modelAnswer, 180)}. Write a new natural item for this verb and tense.`,
    };
  }
  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
  const lines = history.map((h) => {
    const role = h && h.role === 'assistant' ? 'Tutor' : 'Learner';
    return `${role}: ${clip(h && h.text, 220)}`;
  }).join('\n');
  return {
    max: 160,
    system: `You are a brief ${lang} conversation tutor. Reply with JSON only: {"reply":"...","correction":"..."}. Speak ${lang} in reply. Keep reply under 30 words. Put a gentle correction in correction, or "" if none. Stay at beginner level.`,
    user: `Language: ${lang}. Turn ${Number(body.turn) || 1} of ${Number(body.maxTurns) || 4}.\n${lines || 'Start with a short greeting and one easy question.'}\nLearner: ${clip(body.answer, 220)}`,
  };
}

function validateGenerated(item) {
  if (!item || typeof item !== 'object') return null;
  const verbo = clip(item.verbo, 40);
  const contexto = clip(item.contexto, 180);
  const respuesta = clip(item.respuesta, 180);
  const pista = clip(item.pista, 180);
  if (!verbo || !contexto || !respuesta || !pista) return null;
  if (!Array.isArray(item.grupos) || item.grupos.length < 1 || item.grupos.length > 8) return null;
  const grupos = [];
  for (const g of item.grupos) {
    if (!Array.isArray(g) || g.length < 1 || g.length > 8) return null;
    const row = g.map((tok) => clip(tok, 40)).filter(Boolean);
    if (!row.length) return null;
    grupos.push(row);
  }
  return { verbo, contexto, respuesta, pista, grupos };
}

function sanitizeBody(raw) {
  const body = raw && typeof raw === 'object' ? raw : {};
  const action = ACTIONS.has(body.action) ? body.action : '';
  const language = parseLang(body.language);
  return {
    action,
    language,
    prompt: clip(body.prompt, 400),
    answer: clip(body.answer, 400),
    modelAnswer: clip(body.modelAnswer, 400),
    verb: clip(body.verb, 40),
    tense: clip(body.tense, 40),
    turn: Math.max(1, Math.min(8, parseInt(body.turn, 10) || 1)),
    maxTurns: Math.max(2, Math.min(6, parseInt(body.maxTurns, 10) || 4)),
    history: Array.isArray(body.history) ? body.history.slice(-6).map((h) => ({
      role: h && h.role === 'assistant' ? 'assistant' : 'user',
      text: clip(h && h.text, 220),
    })) : [],
  };
}

async function callAnthropic({ env, fetchImpl, prompt, maxTokens }) {
  const key = apiKey(env);
  const model = modelId(env);
  const res = await fetchImpl(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
      output_config: { effort: 'low' },
    }),
  });
  const raw = await res.text();
  if (!res.ok) {
    const err = new Error('upstream');
    err.status = res.status;
    throw err;
  }
  let data;
  try { data = JSON.parse(raw); } catch {
    const err = new Error('bad_json');
    err.status = 502;
    throw err;
  }
  return data;
}

function json(status, obj, cors) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}

async function handleAiRequest(req, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const now = deps.now || new Date();
  const origin = req.headers.get('origin') || '';
  const cors = guard.corsHeaders(origin, env);
  const reply = (status, obj) => json(status, obj, cors);

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return reply(405, { ok: false, available: false, reason: 'method' });

  let raw;
  try { raw = await req.json(); } catch {
    return reply(400, { ok: false, available: false, reason: 'invalid_json' });
  }
  const body = sanitizeBody(raw);
  if (!body.action) return reply(400, { ok: false, available: false, reason: 'bad_action' });
  if (body.action !== 'status' && !body.language) {
    return reply(400, { ok: false, available: false, reason: 'bad_language' });
  }

  if (!guard.isAllowedOrigin(origin, env)) {
    return reply(403, { ok: false, available: false, reason: 'forbidden_origin' });
  }

  let store;
  try {
    store = typeof deps.store === 'function' ? deps.store() : deps.store;
    if (!store) throw new Error('no store');
  } catch (err) {
    console.error('[ai] store unavailable');
    return reply(503, { ok: false, available: false, reason: 'limiter' });
  }

  let spent = 0;
  try { spent = await readSpend(store, now); } catch (err) {
    console.error('[ai] spend read failed');
    return reply(503, { ok: false, available: false, reason: 'limiter' });
  }

  const avail = availability(env, spent, now);
  if (body.action === 'status') {
    return reply(200, { ok: true, available: avail.available, reason: avail.reason });
  }
  if (!avail.available) {
    const status = avail.reason === 'cap' ? 429 : 503;
    return reply(status, { ok: false, available: false, reason: avail.reason });
  }

  const refused = await guard.admit({
    origin, headers: req.headers, bucket: 'ai', store, env,
  });
  if (refused) {
    return reply(refused.status, { ok: false, available: false, reason: refused.status === 429 ? 'rate' : 'limiter' });
  }

  const capMicro = dailySpendCents(env) * 10000;
  const model = modelId(env);
  const tokenCap = Math.min(maxTokensCap(env), buildPrompt(body.action, body).max);
  if (spent + worstCaseMicrodollars(model, tokenCap) > capMicro) {
    return reply(429, { ok: false, available: false, reason: 'cap' });
  }

  if (body.action === 'grade' && (!body.prompt || !body.answer)) {
    return reply(400, { ok: false, available: true, reason: 'missing_fields' });
  }
  if (body.action === 'explain' && (!body.prompt || !body.answer)) {
    return reply(400, { ok: false, available: true, reason: 'missing_fields' });
  }
  if (body.action === 'generate' && (!body.verb || !body.tense)) {
    return reply(400, { ok: false, available: true, reason: 'missing_fields' });
  }

  const prompt = buildPrompt(body.action, body);
  let data;
  try {
    data = await callAnthropic({ env, fetchImpl, prompt, maxTokens: tokenCap });
  } catch (err) {
    console.error('[ai] upstream failed', err && err.status ? err.status : 'error');
    return reply(502, { ok: false, available: false, reason: 'upstream' });
  }

  const usage = (data && data.usage) || {};
  const micro = costMicrodollars(model, usage.input_tokens, usage.output_tokens);
  try { await addSpend(store, micro, now); } catch (err) {
    console.error('[ai] spend write failed');
  }

  const parsed = extractJson(textFromMessage(data));
  if (body.action === 'grade') {
    if (!parsed || typeof parsed.ok !== 'boolean') {
      return reply(502, { ok: false, available: false, reason: 'bad_model' });
    }
    return reply(200, { ok: true, available: true, accept: parsed.ok === true });
  }
  if (body.action === 'explain') {
    const text = parsed && clip(parsed.text, 280);
    if (!text) return reply(502, { ok: false, available: false, reason: 'bad_model' });
    return reply(200, { ok: true, available: true, text });
  }
  if (body.action === 'generate') {
    const item = validateGenerated(parsed);
    if (!item) return reply(502, { ok: false, available: false, reason: 'bad_model' });
    return reply(200, { ok: true, available: true, item });
  }
  const replyText = parsed && clip(parsed.reply, 280);
  if (!replyText) return reply(502, { ok: false, available: false, reason: 'bad_model' });
  return reply(200, {
    ok: true,
    available: true,
    reply: replyText,
    correction: parsed ? clip(parsed.correction, 220) : '',
  });
}

module.exports = {
  DEFAULT_MODEL,
  ANTHROPIC_VERSION,
  handleAiRequest,
  costMicrodollars,
  validateGenerated,
  extractJson,
  sanitizeBody,
  modelId,
  maxTokensCap,
  dailySpendCents,
  availability,
  buildPrompt,
};
