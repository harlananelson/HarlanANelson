# harlananelson.com

Source for [https://harlananelson.com](https://harlananelson.com), a Quarto website deployed by Netlify from `main`.

## Build

Netlify runs `build.sh`, which installs Quarto 1.9.37 and renders the site into `_site`.

Locally, with Quarto on your `PATH`:

```bash
quarto render
```

Node dependencies are only for Netlify Functions:

```bash
npm ci
node --test netlify/lib/guard.test.js tests/*.test.js
```

## Layout

- `*.qmd`, `projects/`, `experience/`, `writings/`, `ontology/` — public site pages
- The public navbar includes an Apps menu for Maat, Languages, and Listen. Standalone HTML apps (`maat.html`, `languages.html`, `live-translator.html`, `assistant.html`, speech drills, `wedding-gallery.html`) stay reachable at their URLs and stay out of search indexes
- `netlify/functions/` — TTS, STT, drill tracking, and Claude drill help

Personal app pages talk to home backends over Tailscale. Those services live in separate repositories.

## Language-drill AI (optional)

The speech drills can ask Claude for flexible grading, mistake explanations, fresh sentences, and short conversation practice. The browser never sees the Anthropic key.

Set these in the Netlify UI (Functions scope):

- `ANTHROPIC_API_KEY` — required for AI help. If it is missing, the drills keep the existing rule-based grading.
- `AI_MODEL` — optional. Default `claude-haiku-5-5`.
- `AI_MAX_TOKENS` — optional. Default `256`, hard-capped at `400`.
- `AI_DAILY_SPEND_CENTS` — optional daily spending cap. Default `50` ($0.50).
- `AI_PER_IP_HOURLY` / `AI_GLOBAL_DAILY` — optional request limits. Defaults `60` per address per hour and `400` per day.
