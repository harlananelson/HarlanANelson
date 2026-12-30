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
- `netlify/functions/` — TTS, STT, and drill tracking

Personal app pages talk to home backends over Tailscale. Those services live in separate repositories.
