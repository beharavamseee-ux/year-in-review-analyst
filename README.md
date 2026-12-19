# Year-in-Review Analyst (PromptWars 2026)

A lightweight, zero-bloat static web application that turns messy journal notes, project logs, or CSV exports into an honest, evidence-grounded reflection, interactive Q&A, realistic next-year plan, and privacy-safe shareable story.

## Problem Solved
Raw year-end notes, incident logs, and retros are hard to synthesize without bias or fluff. **Year-in-Review Analyst** surfaces patterns, turning points, wins, drainers, and blind spots—tying every insight to exact evidence quotes and plainly flagging when evidence is thin.

## Key Features
- **Flexible Input:** Paste raw text or upload `.csv` / `.txt` files directly in the browser via `FileReader`.
- **One-Click Sample Data:** Instant messy real-world dataset (slang, typos, urgent incidents vs. routine days) for live demoing.
- **Evidence-Grounded Dashboard:** Summary KPI strip, Chart.js Monthly Energy & Entry Volume graph, and filterable/sortable insight cards with priority and evidence-strength badges.
- **Ask & Challenge:** Query your year (e.g., *"Which months drained me most, and why?"*) or challenge any conclusion to attach your own context.
- **Privacy Controls & Shareable Story:** Toggle any insight as **Private** to automatically exclude it from the Shareable Story preview and exports.
- **Actionable Exports:** One-click **Copy Summary**, **Copy Story**, **Download .TXT**, and **Download .CSV**.

## How It Works (Live AI + Instant Demo Mode)
1. **Live AI Mode:** Click **API Settings**, paste a Gemini API key (`localStorage` only, never hardcoded), and the app calls `gemini-2.5-flash` with strict JSON schema enforcement.
2. **Instant Demo Mode (Zero-Key Fallback):** With no API key—or if the API times out, fails, or returns malformed JSON—the app seamlessly falls back to a deterministic local parser and rule engine so every workflow works offline during evaluation.

## Edge Cases Handled
- Empty or whitespace-only inputs with inline notifications (no raw `alert()` popups).
- Corrupted, empty, wrong-type, or oversized files (>1.5 MB or 500+ CSV rows capped gracefully).
- Ambiguous/noisy inputs without dates or energy scores (labeled `"Not Specified"` / `"General"`, never hallucinated).
- Malformed JSON or failed network calls from the LLM (automatic fallback to local engine).

## How to Run / Deploy
- **Local:** Open `index.html` directly in any modern browser.
- **GitHub Pages:** Commit `index.html`, `app.js`, and `README.md` to the `main` branch and enable **Settings → Pages → Deploy from branch (`main` / root)**. No build step, Node.js, or backend required.