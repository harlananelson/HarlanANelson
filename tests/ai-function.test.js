// Netlify AI function: origin, missing key, spend cap, mocked success.
// Run: node --test tests/ai-function.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const ai = require("../netlify/lib/ai");

const ORIGIN = "https://harlananelson.com";

function fakeStore(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    m,
    async get(k) { return m.has(k) ? JSON.parse(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
  };
}

function req(body, origin = ORIGIN) {
  return new Request("https://harlananelson.com/.netlify/functions/ai", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      "x-nf-client-connection-ip": "203.0.113.9",
    },
    body: JSON.stringify(body),
  });
}

async function read(res) {
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, json, text };
}

test("default model is the documented Haiku 5.5 id", () => {
  assert.equal(ai.DEFAULT_MODEL, "claude-haiku-5-5");
  assert.equal(ai.modelId({}), "claude-haiku-5-5");
  assert.equal(ai.maxTokensCap({}), 256);
  assert.equal(ai.dailySpendCents({}), 50);
});

test("bad origin is refused", async () => {
  const res = await read(await ai.handleAiRequest(req({ action: "status" }, "https://evil.example"), {
    env: { ANTHROPIC_API_KEY: "sk-test-secret" },
    store: fakeStore(),
    fetchImpl: async () => { throw new Error("should not fetch"); },
  }));
  assert.equal(res.status, 403);
  assert.equal(res.json.reason, "forbidden_origin");
  assert.equal(res.text.includes("sk-test-secret"), false);
});

test("missing key reports unavailable and does not call Anthropic", async () => {
  let called = false;
  const env = {};
  const status = await read(await ai.handleAiRequest(req({ action: "status" }), {
    env, store: fakeStore(), fetchImpl: async () => { called = true; },
  }));
  assert.equal(status.status, 200);
  assert.equal(status.json.available, false);
  assert.equal(status.json.reason, "missing_key");

  const grade = await read(await ai.handleAiRequest(req({
    action: "grade", language: "es", prompt: "di hola", answer: "hola", modelAnswer: "hola",
  }), {
    env, store: fakeStore(), fetchImpl: async () => { called = true; },
  }));
  assert.equal(grade.status, 503);
  assert.equal(grade.json.available, false);
  assert.equal(grade.json.reason, "missing_key");
  assert.equal(called, false);
});

test("daily spending cap blocks the call", async () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const store = fakeStore({ "ai/spend/2026-12-30": JSON.stringify({ n: 50 * 10000 }) });
  let called = false;
  const res = await read(await ai.handleAiRequest(req({
    action: "grade", language: "en", prompt: "Say hello", answer: "hello", modelAnswer: "Hello.",
  }), {
    env: { ANTHROPIC_API_KEY: "sk-test-secret", AI_DAILY_SPEND_CENTS: "50" },
    store,
    now,
    fetchImpl: async () => { called = true; },
  }));
  assert.equal(res.status, 429);
  assert.equal(res.json.reason, "cap");
  assert.equal(called, false);
  assert.equal(res.text.includes("sk-test-secret"), false);
});

test("success with a mocked Anthropic API", async () => {
  const store = fakeStore();
  let sent;
  const fetchImpl = async (url, opts) => {
    sent = { url, opts };
    assert.equal(url, "https://api.anthropic.com/v1/messages");
    assert.equal(opts.headers["x-api-key"], "sk-test-secret");
    const payload = JSON.parse(opts.body);
    assert.equal(payload.model, "claude-haiku-5-5");
    assert.ok(payload.max_tokens <= 256);
    assert.equal(payload.output_config.effort, "low");
    return new Response(JSON.stringify({
      content: [{ type: "text", text: '{"ok":true}' }],
      usage: { input_tokens: 80, output_tokens: 8 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const res = await read(await ai.handleAiRequest(req({
    action: "grade",
    language: "es",
    prompt: "él, ayer, feliz",
    answer: "él fue feliz ayer",
    modelAnswer: "él fue muy feliz ayer por la tarde.",
  }), {
    env: { ANTHROPIC_API_KEY: "sk-test-secret" },
    store,
    fetchImpl,
  }));

  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.accept, true);
  assert.equal(res.text.includes("sk-test-secret"), false);
  assert.ok(sent);
  const spent = JSON.parse(store.m.get("ai/spend/" + new Date().toISOString().slice(0, 10)));
  assert.ok(spent.n > 0);
});

test("upstream failure stays generic and hides the key", async () => {
  const res = await read(await ai.handleAiRequest(req({
    action: "explain", language: "ja", prompt: "eat", answer: "tabemasu", modelAnswer: "たべます",
  }), {
    env: { ANTHROPIC_API_KEY: "sk-test-secret" },
    store: fakeStore(),
    fetchImpl: async () => new Response("invalid x-api-key sk-test-secret", { status: 401 }),
  }));
  assert.equal(res.status, 502);
  assert.equal(res.json.reason, "upstream");
  assert.equal(res.text.includes("sk-test-secret"), false);
});
