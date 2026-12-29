# PayGuard — Pre-Payment Invoice Fraud & Error Guard

**Live Demo (Cloud Run):** https://payguard-288487120530.asia-south1.run.app

PayGuard is a web application for Indian SMB accounts-payable teams that checks vendor invoices against purchase orders and saved vendor records before payment is released.

**Core principle:** Gemini reads documents and explains findings, deterministic server code enforces every fraud rule and sets the risk level, and a human makes the final payment decision.

---

## Stack

- **Frontend:** React + TypeScript + Vite
- **Backend:** Node.js 20+ + Express + TypeScript
- **AI:** Official `@google/genai` SDK (`GEMINI_MODEL=gemini-3.8-flash`) with strict JSON Schema extraction + Zod validation and read-only function calling
- **Storage:** In-memory store behind a `Storage` interface, seeded with fictional vendor **ABC Traders**
- **Deployment:** Single container (`Dockerfile`) serving both UI and API on `PORT` (default `8080`) for Google Cloud Run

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
   For development with hot reload:
   ```bash
   npm run dev
   ```

---

## Deterministic Fraud & Error Rules (R1–R8)

Server code always evaluates all 8 rules before the AI agent runs:

| Code | Rule | Severity |
| --- | --- | --- |
| `R1` | Same vendor GSTIN and invoice number (ignoring case, spaces, hyphens, slashes) already exists | High |
| `R2` | Invoice bank account or IFSC differs from saved vendor record (compared on full values; masked to last 4 digits in API/UI/logs) | High |
| `R3` | Unit price or quantity exceeds the purchase order | Medium |
| `R4` | Line items + tax differ from total by more than ₹1 | Medium |
| `R5` | GSTIN fails `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` | Medium |
| `R6` | Vendor GSTIN is not in saved records | Medium |
| `R7` | Invoice line item is not on the purchase order | Medium |
| `R8` | Any required field is missing or unreadable (`null`) | Needs review |

**Risk precedence (first match wins):**
1. **High:** Any High flag, or 3+ Medium flags → automatically sets status to **Held**. Approving a High-risk invoice requires a typed reason (enforced on both client and server).
2. **Needs review:** `R8` fired.
3. **Medium:** 1–2 Medium flags.
4. **Low:** No flags.

---

## Read-Only Investigation Agent

After rules run, Gemini executes read-only function calling (capped at 5 calls) using:
- `get_rule_results(caseId)`
- `get_vendor_record(gstin)`
- `get_invoice_history(gstin)`

All tools return masked bank accounts only (`••••1234`). The agent returns a plain-English explanation, recommended action, and a copyable draft vendor verification email (never sent), instructing AP staff to verify bank changes via a phone number already on file. The agent cannot modify `flags`, `riskLevel`, or `status`.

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

- `POST /api/cases` — Validate & upload invoice + PO (PDF/JPG/PNG, max 10 MB each, rate-limited per IP, temp files deleted immediately), extract via Gemini, run R1–R8, run agent
- `GET /api/cases` — List reviewed cases
- `GET /api/cases/:id` — Fetch a single case
- `POST /api/cases/:id/decision` — Record `Approved`, `Held`, or `Rejected` (typed reason required for High-risk approval)
- `GET /api/vendors` — List seeded vendors (bank accounts masked)
- `POST /api/reset` — Clear in-memory cases before a demo
- `GET /api/health` — Service health & active model

---

## Deploy to Google Cloud Run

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
