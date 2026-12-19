# Year-in-Review Analyst (PromptWars 2026)

A lightweight, zero-build static web application that turns messy journal notes, project logs, or CSV exports into an honest, evidence-grounded reflection, live interactive Q&A, realistic next-year plan, and privacy-safe shareable story—powered by **live Gemini 3.1 Flash Lite**.

## Problem Solved
Raw year-end notes, incident logs, and retros are hard to synthesize without bias or fluff. **Year-in-Review Analyst** surfaces patterns, turning points, wins, drainers, and blind spots—tying every insight to exact evidence quotes and plainly flagging when evidence is thin.

## Key Features
- **Zero-Key Live AI:** Connects directly to a secure Google Apps Script proxy holding `GEMINI_API_KEY` in server Script Properties (never exposed in the repo or browser). Judges can click **Load Sample Data → Analyze My Year** immediately.
- **Flexible Input:** Paste raw text or upload `.csv` / `.txt` files directly in the browser via `FileReader` (strictly capped at 500 rows / 1.5 MB).
- **Evidence-Grounded Dashboard:** Color-coded KPI strip, Chart.js Monthly Energy & Entry Volume graph (with SHA-384 SRI integrity check), and filterable/sortable insight cards with vibrant category pills and evidence-strength badges.
- **Live Ask & Challenge:** Ask open-ended questions backed by live Gemini 3.1 Flash Lite or challenge any insight to attach your own context.
- **Privacy Controls & Shareable Story:** Mark any insight as **Private** to automatically exclude it from the Shareable Story preview and exports.
- **Safe Exports:** One-click **Copy Summary**, **Copy Story**, **Download .TXT**, and **Download .CSV** (with formula-injection neutralization).

## Security & Accessibility
- **No hardcoded secrets:** API key lives only in server Script Properties.
- **Strict Content-Security-Policy** (`base-uri 'self'`, `form-action 'self'`, `object-src 'none'`), `strict-origin-when-cross-origin` referrer policy, and Chart.js SHA-384 SRI integrity hash.
- **Output escaping & sanitization:** Safe DOM creation and `escapeHtml()` against XSS; `sanitizeCsvCell()` against CSV formula injection (`=`, `+`, `-`, `@`, tab, CR).
- **WCAG / ARIA compliance:** Tablist/tab/tabpanel semantics, `aria-selected`, `aria-pressed`, `aria-live="polite"`, accessible modal dialog with Escape close and focus restoration, and high-contrast Tailwind colors.

## Edge Cases Handled
- Empty, whitespace-only, wrong-type, corrupted, or oversized inputs (>1.5 MB or 500+ rows strictly capped).
- Sparse or undated entries (labeled `"Not Specified"` / `"General"`, never hallucinated).
- Network errors, malformed JSON, empty responses, and 30-second timeouts surfaced with honest inline toasts (zero mock fallbacks).

## Testing
Zero external dependencies required (uses built-in `node:test` and `node:assert/strict` on Node 18+):

```bash
npm run check   # Syntax check app.js
npm test        # Run unit & mocked-fetch integration tests
```

## Live Deployment
- **Live App:** https://beharavamseee-ux.github.io/year-in-review-analyst/
- **Hosting:** Static GitHub Pages from `main` (no bundler or `node_modules`).