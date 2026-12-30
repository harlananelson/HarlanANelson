// Client fallback helpers: drills keep rule-based grading when AI is off or down.
// Run: node --test tests/drill-ai-fallback.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ai = require("../drill-ai");

const ROOT = path.join(__dirname, "..");

test("AI stays off unless the function is available and the setting is on", () => {
  assert.equal(ai.shouldUseAi({ available: false, enabled: true }), false);
  assert.equal(ai.shouldUseAi({ available: true, enabled: false }), false);
  assert.equal(ai.shouldUseAi({ available: true, enabled: true }), true);
});

test("fallback grading keeps the rule-based result", () => {
  const wrong = ai.fallbackGrade({ correcto: false, notas: ["Missing a key idea."] });
  assert.equal(wrong.correcto, false);
  assert.equal(wrong.aiAccepted, false);
  assert.equal(wrong.fallback, true);
  const right = ai.fallbackGrade({ correcto: true, notas: [] });
  assert.equal(right.correcto, true);
});

test("generated items must pass local validation", () => {
  const analizar = (usuario, item) => ({
    correcto: (item.grupos || []).every((g) => g.some((tok) => String(usuario).includes(tok))),
  });
  const good = ai.validateGeneratedItem({
    verbo: "hablar",
    contexto: "yo, ahora, con Ana",
    respuesta: "yo hablo con Ana ahora",
    pista: "presente",
    grupos: [["hablo"], ["Ana"]],
  }, analizar);
  assert.ok(good);
  assert.equal(ai.validateGeneratedItem({ verbo: "hablar" }, analizar), null);
  assert.equal(ai.validateGeneratedItem({
    verbo: "hablar",
    contexto: "x",
    respuesta: "otra cosa",
    pista: "p",
    grupos: [["hablo"]],
  }, analizar), null);
});

test("fresh-sentence fallback picks from the built-in bank", () => {
  const bank = [
    { id: "hablar-presente-0", verbo: "hablar", respuesta: "a" },
    { id: "comer-futuro-0", verbo: "comer", respuesta: "b" },
  ];
  const extraer = (id) => (id.includes("-presente-") ? "presente" : "futuro");
  const item = ai.pickBankFallback(bank, "hablar", "presente", extraer);
  assert.equal(item.id, "hablar-presente-0");
  const any = ai.pickBankFallback(bank, "nope", "presente", extraer);
  assert.ok(any);
});

test("conversation ends after the configured turns", () => {
  assert.equal(ai.conversationDone(3, 4), false);
  assert.equal(ai.conversationDone(4, 4), true);
});

test("all four drills load the shared AI client", () => {
  for (const file of [
    "spanish-speech-drill.html",
    "english-speech-drill.html",
    "japanese-speech-drill.html",
    "swahili-speech-drill.html",
  ]) {
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.match(html, /drill-ai\.js/);
    assert.doesNotMatch(html, /ANTHROPIC_API_KEY/);
    assert.doesNotMatch(html, /sk-ant-/);
  }
  const client = fs.readFileSync(path.join(ROOT, "drill-ai.js"), "utf8");
  assert.match(client, /AI help is unavailable/);
  assert.doesNotMatch(client, /ANTHROPIC_API_KEY/);
});
