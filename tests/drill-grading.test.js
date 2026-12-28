// Model-answer grading checks for the four language drills.
// Run: node --test tests/drill-grading.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function loadJsArray(file, marker) {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  const i = text.indexOf(marker);
  assert.ok(i >= 0, marker + " not found in " + file);
  const start = text.indexOf("[", i);
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let k = start; k < text.length; k++) {
    const ch = text[k];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, k + 1));
    }
  }
  throw new Error("unterminated array in " + file);
}

function extractFn(html, name) {
  const re = new RegExp("function " + name + "\\([\\s\\S]*?\\n\\}");
  const m = html.match(re);
  assert.ok(m, name + " not found");
  return m[0];
}

function loadGrader(htmlFile, extraNames) {
  const html = fs.readFileSync(path.join(ROOT, htmlFile), "utf8");
  const names = ["normalizar", "textoPlano", "incluyeAlguna", "analizar"].concat(extraNames || []);
  const chunks = [];
  if (html.includes("function expandContractions")) chunks.push(extractFn(html, "expandContractions"));
  if (html.includes("function removeCommonExtras")) chunks.push(extractFn(html, "removeCommonExtras"));
  if (html.includes("function quitarExtrasComunes")) chunks.push(extractFn(html, "quitarExtrasComunes"));
  if (html.includes("function convertirHoraYNumeroBasico")) chunks.push(extractFn(html, "convertirHoraYNumeroBasico"));
  for (const name of names) chunks.push(extractFn(html, name));
  const ALL_TENSES = [];
  const sandbox = { ALL_TENSES, extraerTiempo: () => "x", feedbackPorTiempo: () => [] };
  const fn = new Function(
    "ALL_TENSES",
    "extraerTiempo",
    "feedbackPorTiempo",
    chunks.join("\n") + "\nreturn { analizar, textoPlano, incluyeAlguna };"
  );
  return fn(ALL_TENSES, sandbox.extraerTiempo, sandbox.feedbackPorTiempo);
}

function emptyKeyPhrases(exercises) {
  const bad = [];
  for (const ex of exercises) {
    for (const group of ex.grupos || []) {
      if (!group || group.every((tok) => !String(tok || "").trim())) bad.push(ex.id);
    }
  }
  return bad;
}

function assertBank(label, exercises, grader) {
  assert.ok(exercises.length > 0, label + " has exercises");
  const empty = emptyKeyPhrases(exercises);
  assert.deepStrictEqual(empty, [], label + " has empty key phrases: " + empty.slice(0, 8).join(", "));
  const fails = [];
  for (const ex of exercises) {
    const res = grader.analizar(ex.respuesta, ex);
    if (!res.correcto) fails.push(ex.id + " :: " + ex.respuesta);
  }
  assert.deepStrictEqual(fails, [], label + " model answers failed grading:\n" + fails.slice(0, 12).join("\n"));
}

test("English model answers pass grading and key phrases are non-empty", () => {
  const exercises = loadJsArray("english-speech-drill.html", "const exercises = ");
  const grader = loadGrader("english-speech-drill.html");
  assertBank("English", exercises, grader);
  const already = exercises.find((ex) => ex.id === "go-present_perfect-93");
  assert.ok(already, "go-present_perfect-93 missing");
  assert.equal(grader.analizar(already.respuesta, already).correcto, true);
});

test("Spanish model answers pass grading and key phrases are non-empty", () => {
  const exercises = loadJsArray("spanish-drill-data.js", "const actividades = ");
  const grader = loadGrader("spanish-speech-drill.html");
  assertBank("Spanish", exercises, grader);
  assert.equal(exercises.some((ex) => ex.verbo === "joder" || String(ex.id).startsWith("joder-")), false);
});

test("Japanese model answers pass grading and -masen rejects -masen deshita", () => {
  const exercises = loadJsArray("japanese-speech-drill.html", "const exercises = ");
  const grader = loadGrader("japanese-speech-drill.html");
  assertBank("Japanese", exercises, grader);
  const masen = exercises.find((ex) => /-masen-\d+$/.test(ex.id));
  assert.ok(masen, "no masen item");
  const pastNeg = masen.respuesta + "でした";
  assert.equal(grader.analizar(pastNeg, masen).correcto, false);
  const roma = masen.grupos.flat().find((tok) => /masen$/.test(tok));
  if (roma) {
    assert.equal(grader.analizar(roma + "deshita", masen).correcto, false);
  }
});

test("Swahili model answers pass grading and key phrases are non-empty", () => {
  const exercises = loadJsArray("swahili-speech-drill.html", "const exercises = ");
  const grader = loadGrader("swahili-speech-drill.html");
  assertBank("Swahili", exercises, grader);
});

test("recognition stop finishes capture instead of aborting", () => {
  const core = fs.readFileSync(path.join(ROOT, "drill-recognition-engines-core.js"), "utf8");
  const stop = core.match(/stop:\s*function\s*\(\)\s*\{[\s\S]*?\n    \}/);
  const abort = core.match(/abort:\s*function\s*\(\)\s*\{[\s\S]*?\n    \}/);
  assert.ok(stop, "stop() not found");
  assert.ok(abort, "abort() not found");
  assert.match(stop[0], /finishCapture\(\)/);
  assert.doesNotMatch(stop[0], /abortCapture\(\)/);
  assert.match(abort[0], /abortCapture\(\)/);
  assert.match(core, /pareceSafari\(\)/);
});

test("Japanese progress uses its own store and can migrate legacy data", () => {
  const html = fs.readFileSync(path.join(ROOT, "japanese-speech-drill.html"), "utf8");
  assert.match(html, /japaneseDrillProgress\.v1/);
  assert.match(html, /migrateJapaneseProgress/);
  assert.match(html, /const PROGRESS_STORE = 'japaneseDrillProgress\.v1'/);
  assert.doesNotMatch(html, /const PROGRESS_STORE = 'englishDrillProgress\.v1'/);
});

test("Spanish exercise data lives outside the page", () => {
  const html = fs.readFileSync(path.join(ROOT, "spanish-speech-drill.html"), "utf8");
  assert.match(html, /spanish-drill-data\.js/);
  assert.doesNotMatch(html, /const actividades = \[/);
  assert.ok(fs.statSync(path.join(ROOT, "spanish-speech-drill.html")).size < 200000);
});
