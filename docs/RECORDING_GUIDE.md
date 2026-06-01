# Recording guide

Demo videos to produce for the portfolio. Total runtime ≈ 2 min 25 sec.

Capture at 1440×900 in your terminal/browser, export as GIF (≤ 8 MB each) or MP4. Store in `docs/media/`.

---

## 1. Hero GIF — 25 s

Goal: convey end-to-end RAG flow at a glance.

**Shot list**
1. (0–3 s) `/documents` empty state
2. (3–8 s) Drag a PDF onto the upload zone → toast "Processing..."
3. (8–14 s) Realtime status flips to **Ready**
4. (14–18 s) Navigate to `/chat`, type a question
5. (18–25 s) Streaming answer appears with `[#1] [#2]` citation pills — click `[#1]` → side panel opens showing the source chunk

Tip: pre-warm the page so the upload-to-ready transition is snappy. Pick a short PDF (~10 pages) so embedding finishes in ≤ 8 s.

---

## 2. Privacy panel walkthrough — 40 s

Goal: show the live data-flow diagram and audit log.

**Shot list**
1. (0–5 s) Navigate to `/privacy`. Camera pans across the react-flow diagram.
2. (5–15 s) Hover the inference edge — narrator notes "in Groq mode, this edge is red because data leaves the device."
3. (15–25 s) Scroll down to the four privacy cards — "Encrypted at rest", "What leaves your infra", "What gets logged", "Threat model".
4. (25–40 s) Scroll to audit log. Show one entry expanded with query, confidence, latency, backend.

---

## 3. Local Ollama swap — 60 s

Goal: prove the env-var swap. The headline portfolio moment.

**Shot list**
1. (0–8 s) Split screen: browser on `/chat` (Groq mode, badge shows `groq:llama-3.1-70b-versatile`) · terminal showing `cat .env.local | grep INFERENCE_BACKEND` → `groq`.
2. (8–20 s) Send a question. Streaming answer arrives. Pause briefly on the model badge.
3. (20–32 s) Terminal: `sed -i '' 's/INFERENCE_BACKEND=groq/INFERENCE_BACKEND=ollama/' .env.local`. Stop dev server (Ctrl-C) and restart.
4. (32–45 s) Refresh `/privacy` — diagram updates: inference edge is now green, label reads "Local Ollama".
5. (45–60 s) Send the same question. Identical UX, model badge now shows `ollama:llama3.1:8b`. Camera lingers on **zero network requests to Groq** in the DevTools Network tab.

Setup before recording:
```bash
ollama serve &
ollama pull llama3.1:8b
```

---

## 4. Honest-offline demo — 20 s

Goal: prove the model refuses to hallucinate beyond the corpus.

**Shot list**
1. (0–5 s) `/chat` with a single document indexed (e.g. a Rust paper).
2. (5–12 s) Ask something clearly outside the corpus: *"What's the latest news in K-pop?"*
3. (12–20 s) Reply begins with **"I don't have enough information in your documents to answer this confidently..."** followed by the closest (still-irrelevant) chunks as related material. Camera holds on the confidence badge (likely 20–40%).

---

## Capture commands

macOS:
```bash
# Built-in screen recording: ⇧⌘5 → record selected portion → trim → export.
# Convert MP4 → GIF (smaller file):
ffmpeg -i hero.mov -vf "fps=15,scale=1100:-1:flags=lanczos" -loop 0 docs/media/hero.gif
```

Linux:
```bash
peek &        # https://github.com/phw/peek — simple GIF recorder
```
