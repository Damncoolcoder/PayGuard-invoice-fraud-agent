# PayGuard — Pre-Payment Invoice Fraud & Error Agent

- **Live Demo (Google Cloud Run):** https://payguard-288487120530.asia-south1.run.app
- **Backup / Personal Demo (Render Free):** https://payguard-invoice-fraud-agent.onrender.com

PayGuard is a FinTech pre-payment invoice fraud and error guard built for Indian SMB accounts-payable teams. It checks vendor invoices against purchase orders and saved vendor master records before NEFT/RTGS money leaves the company account.

**Core principle:** Gemini 3.8 Flash reads documents and investigates findings, deterministic server code enforces all 8 FinTech rules (`R1–R8`) and owns the risk level, and a human makes every final payment decision.

---

## Demo Video (45s HD with Voiceover & Captions)

- **Watch / Download Demo Video:** [docs/payguard-demo.mp4](https://github.com/Damncoolcoder/PayGuard-invoice-fraud-agent/blob/main/docs/payguard-demo.mp4) (`1280×720`, 45s, narrated with Gemini 3.8 Flash TTS)

Shows the complete live flow on Cloud Run: FinTech KPI bar → `INV-102` + `PO-101` extraction with red bank-account mismatch highlight (`••••9876` vs `••••1234`) → `High Risk` + auto-`Held` → 8-Control Compliance Matrix (`R1–R8`) → 3 real read-only Gemini agent tool calls → live **తెలుగు (Telugu)** / **हिंदी (Hindi)** translation toggle & unsent verification email draft → History audit log with 1-click CSV export.

---

## Key Features

- **Live Schema-Validated Extraction (`gemini-3.8-flash`):** Uploads PDF/JPG/PNG (≤10 MB each, MIME + magic-byte validated, temp files deleted immediately, per-IP rate-limited) and extracts Invoice & PO fields via `@google/genai` `responseJsonSchema` + `zod` validation. Missing values return `null` (never guessed); failed calls retry once and surface real errors (zero mock/fallback AI outputs).
- **8 Deterministic FinTech Controls (`R1–R8`) + Compliance Matrix:** Plain TypeScript code evaluates every check, renders `PASS` / `HIGH` / `MEDIUM` / `NEEDS REVIEW` compliance chips, and sets exact first-match risk precedence (`High` → `Needs review` → `Medium` → `Low`). High-risk invoices are automatically set to **`Held`**.
- **Full Bank Comparison with Strict Last-4 Masking:** Compares full bank account numbers & IFSC server-side (catching even two different accounts sharing the same last 4 digits) while masking to last 4 digits (`••••1234`) across every API response, tool output, UI card, and server log.
- **Side-by-Side Mismatch Diff Highlighting:** Visually flags mismatched `Bank Account`, `IFSC`, `GSTIN`, overbilled line items, and `Grand Total` directly on the Vendor Invoice vs Purchase Order cards.
- **Read-Only Gemini Investigation Agent (Max 5 Calls):** Executes real read-only function calling (`get_rule_results`, `get_vendor_record`, `get_invoice_history`) to produce a plain-English explanation, recommended action, and copyable draft verification email (never sent) advising staff to verify bank changes via a phone number **already on file**. Cannot modify flags, risk level, or status.
- **Regional Indian Language Explanations (English · हिंदी · తెలుగు):** On-demand live Hindi and Telugu translation of explanations, recommended actions, and draft emails via `POST /api/cases/:id/translate` (cached in memory, preserving masked accounts & rule codes verbatim).
- **Human-in-the-Loop Decisions & Audit Export:** Approve / Hold / Reject controls with server-enforced typed justification required to approve High-risk invoices, Executive KPI bar (`At-Risk Value Protected ₹`), and one-click Tally/Excel-ready **Export CSV** on the History tab.

---

## Stack

- **Frontend:** React + TypeScript + Vite (responsive desktop & mobile UI)
- **Backend:** Node.js 22 + Express + TypeScript
- **AI:** Official `@google/genai` SDK (`GEMINI_MODEL=gemini-3.8-flash`)
- **Storage:** In-memory store behind a `Storage` interface, seeded with fictional vendor **ABC Traders**
- **Tests:** Vitest (**20 / 20 tests passing** across `rules.test.ts`, `decision.test.ts`, `agent.test.ts`, and `translator.test.ts`)
- **Deployment:** Single multi-stage `Dockerfile` serving both UI and API on `PORT` (default `8080`) for Google Cloud Run or Render

---

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from `.env.example` and add your Gemini API key (`.env` is gitignored):
   ```bash
   cp .env.example .env
   ```
   ```env
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=gemini-3.8-flash
   PORT=8080
   ```
3. Generate real sample PDFs (optional — already included in `samples/`):
   ```bash
   npm run samples:generate
   ```
4. Run tests:
   ```bash
   npm test
   ```
5. Build and run locally on `http://localhost:8080`:
   ```bash
   npm run build
   npm start
   ```

---

## Deterministic Fraud & Error Rules (R1–R8)

| Code | Rule | Severity |
| --- | --- | --- |
| `R1` | Same vendor GSTIN and invoice number (ignoring case, spaces, hyphens, slashes) already exists | High |
| `R2` | Invoice bank account or IFSC differs from saved vendor record (full comparison; masked everywhere else) | High |
| `R3` | Unit price or quantity exceeds the purchase order | Medium |
| `R4` | Line items + tax differ from total by more than ₹1 | Medium |
| `R5` | GSTIN fails `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` | Medium |
| `R6` | Vendor GSTIN is not in saved records | Medium |
| `R7` | Invoice line item is not on the purchase order | Medium |
| `R8` | Any required field is missing or unreadable (`null`) | Needs review |

**Risk precedence (first match wins):**
1. **High:** Any High flag, or 3+ Medium flags → auto-status **`Held`** (typed reason required to approve)
2. **Needs review:** `R8` fired
3. **Medium:** 1–2 Medium flags
4. **Low:** No flags

---

## Sample Scenarios (Real PDFs)

Seeded fictional vendor: **ABC Traders** (`GSTIN: 36ABCDE1234F1Z5`, account ending `1234`, IFSC `DEMO0001234`).
Purchase Order (`PO-101.pdf`): 10 Ergonomic Office Chairs @ ₹2,500 + 18% GST = ₹29,500.

Run in order:
1. `INV-101.pdf` + `PO-101.pdf` → **Low** (0 flags)
2. `INV-101.pdf` again → **High** (`R1`, Held)
3. `INV-102.pdf` (account ending `9876`) → **High** (`R2`, Held)
4. `INV-103.pdf` (unit price ₹2,800, total ₹33,040) → **Medium** (`R3`)

---

## API Endpoints

- `POST /api/cases` — Validate & upload invoice + PO, extract via Gemini, run R1–R8, run read-only agent
- `GET /api/cases` — List reviewed cases
- `GET /api/cases/:id` — Fetch a single case
- `POST /api/cases/:id/decision` — Record `Approved`, `Held`, or `Rejected` (typed reason required for High-risk approval)
- `POST /api/cases/:id/translate` — On-demand live Hindi (`hi`) or Telugu (`te`) translation of agent output
- `GET /api/vendors` — List seeded vendors (bank accounts masked)
- `POST /api/reset` — Clear in-memory cases before a demo
- `GET /api/health` — Service health & active model

---

## Deploy (Google Cloud Run or Render)

### Google Cloud Run
Store `GEMINI_API_KEY` in Google Secret Manager and grant your Cloud Run runtime service account `roles/secretmanager.secretAccessor`, then deploy from this directory:

```bash
gcloud run deploy payguard \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --max-instances 1 \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest \
  --set-env-vars GEMINI_MODEL=gemini-3.8-flash
```

### Render (Free Docker Web Service)
Connect this repository on Render with Runtime = **Docker**, Health Check Path = `/api/health`, and environment variables `GEMINI_MODEL=gemini-3.8-flash` and `GEMINI_API_KEY=<your-key>`.
