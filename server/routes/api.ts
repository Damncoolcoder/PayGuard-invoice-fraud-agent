import crypto from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { config, hasGeminiKey } from '../config.js';
import { AgentExecutionError, runInvestigationAgent } from '../services/agent.js';
import { extractDocument } from '../services/extractor.js';
import { sanitizeErrorMessage } from '../services/gemini.js';
import { evaluateRules } from '../services/rules.js';
import { translateAgentContent } from '../services/translator.js';
import { store } from '../storage/memoryStore.js';
import { CaseRecord, CaseStatus, toPublicCase, toPublicVendor } from '../types.js';

export const apiRouter = Router();

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const uploadTempDir = path.join(os.tmpdir(), 'payguard-uploads');
fs.mkdirSync(uploadTempDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadTempDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: {
    fileSize: config.maxUploadBytes,
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error(`Unsupported file type "${file.mimetype}". Allowed: PDF, JPG, PNG.`));
      return;
    }
    cb(null, true);
  },
});

const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many invoice uploads from this visitor. Please wait a few minutes and try again.',
    });
  },
});

function hasValidMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 5) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d
    );
  }
  return false;
}

async function cleanupFiles(files: Array<Express.Multer.File | undefined>): Promise<void> {
  await Promise.all(
    files
      .filter((f): f is Express.Multer.File => Boolean(f?.path))
      .map((f) => fs.promises.unlink(f.path).catch(() => {}))
  );
}

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'payguard',
    phase: 6,
    model: config.geminiModel,
    geminiConfigured: hasGeminiKey(),
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get('/vendors', (_req, res) => {
  const vendors = store.getVendors().map(toPublicVendor);
  res.json({ vendors });
});

apiRouter.get('/cases', (_req, res) => {
  const cases = store.listCases().map(toPublicCase);
  res.json({ cases });
});

apiRouter.get('/cases/:id', (req, res) => {
  const found = store.getCaseById(req.params.id);
  if (!found) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  res.json({ case: toPublicCase(found) });
});

const uploadFields = upload.fields([
  { name: 'invoice', maxCount: 1 },
  { name: 'purchaseOrder', maxCount: 1 },
]);

function handleUploadMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  uploadFields(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Each uploaded file must be 10 MB or smaller.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid file upload.',
    });
  });
}

apiRouter.post('/cases', uploadRateLimiter, handleUploadMiddleware, async (req, res) => {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const invoiceFile = files?.invoice?.[0];
  const poFile = files?.purchaseOrder?.[0];

  try {
    if (!invoiceFile || !poFile) {
      res.status(400).json({
        error: 'Both invoice and purchaseOrder files are required.',
      });
      return;
    }

    if (invoiceFile.size === 0 || poFile.size === 0) {
      res.status(400).json({ error: 'Uploaded files cannot be empty.' });
      return;
    }

    const [invoiceBuffer, poBuffer] = await Promise.all([
      fs.promises.readFile(invoiceFile.path),
      fs.promises.readFile(poFile.path),
    ]);

    if (!hasValidMagicBytes(invoiceBuffer, invoiceFile.mimetype)) {
      res.status(400).json({
        error: 'Invoice file content does not match a valid PDF, JPG, or PNG file.',
      });
      return;
    }

    if (!hasValidMagicBytes(poBuffer, poFile.mimetype)) {
      res.status(400).json({
        error: 'Purchase Order file content does not match a valid PDF, JPG, or PNG file.',
      });
      return;
    }

    // Delete temporary uploaded files immediately after reading into memory for extraction
    await cleanupFiles([invoiceFile, poFile]);

    const [invoice, purchaseOrder] = await Promise.all([
      extractDocument({
        docType: 'invoice',
        buffer: invoiceBuffer,
        mimeType: invoiceFile.mimetype,
      }),
      extractDocument({
        docType: 'purchase_order',
        buffer: poBuffer,
        mimeType: poFile.mimetype,
      }),
    ]);

    const rulesResult = evaluateRules({
      invoice,
      purchaseOrder,
      existingCases: store.listCases(),
      findVendorByGstin: (gstin) => store.getVendorByGstin(gstin),
    });

    const record: CaseRecord = {
      id: crypto.randomUUID(),
      invoice,
      purchaseOrder,
      rulesEvaluated: true,
      flags: rulesResult.flags,
      riskLevel: rulesResult.riskLevel,
      agentSteps: [],
      agentError: null,
      explanation: null,
      recommendedAction: null,
      emailDraft: null,
      status: rulesResult.status,
      decisionReason: null,
      createdAt: new Date().toISOString(),
    };

    store.saveCase(record);
    console.log(
      `[Rules] case=${record.id.slice(0, 8)} doc=${invoice.documentNumber ?? 'null'} risk=${record.riskLevel} status=${record.status} flags=${record.flags.map((f) => f.code).join(',') || 'none'}`
    );

    // Run read-only Gemini investigation agent AFTER deterministic rules.
    // The agent CANNOT modify flags, riskLevel, or status. If it fails, rule results still return cleanly.
    let finalRecord = record;
    try {
      const agentResult = await runInvestigationAgent(record.id, store);
      finalRecord = {
        ...record,
        agentSteps: agentResult.agentSteps,
        agentError: null,
        explanation: agentResult.explanation,
        recommendedAction: agentResult.recommendedAction,
        emailDraft: agentResult.emailDraft,
      };
    } catch (agentErr) {
      const errorMessage = sanitizeErrorMessage(agentErr);
      const partialSteps =
        agentErr instanceof AgentExecutionError ? agentErr.agentSteps : [];
      console.error(
        `[Agent] case=${record.id.slice(0, 8)} failed cleanly (rule results preserved): ${errorMessage}`
      );
      finalRecord = {
        ...record,
        agentSteps: partialSteps,
        agentError: errorMessage,
      };
    }

    store.updateCase(finalRecord);
    res.status(201).json({ case: toPublicCase(finalRecord) });
  } catch (err) {
    const message = sanitizeErrorMessage(err);
    const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
    res.status(status).json({ error: message });
  } finally {
    await cleanupFiles([invoiceFile, poFile]);
  }
});

const DecisionBodySchema = z.object({
  decision: z.enum(['Approve', 'Approved', 'Hold', 'Held', 'Reject', 'Rejected']),
  reason: z.string().max(500).optional().nullable(),
});

function mapDecisionToStatus(
  decision: z.infer<typeof DecisionBodySchema>['decision']
): CaseStatus {
  if (decision === 'Approve' || decision === 'Approved') return 'Approved';
  if (decision === 'Hold' || decision === 'Held') return 'Held';
  return 'Rejected';
}

apiRouter.post('/cases/:id/decision', (req, res) => {
  const existing = store.getCaseById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }

  const parsed = DecisionBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid decision payload. Expected decision: Approved, Held, or Rejected.',
    });
    return;
  }

  const nextStatus = mapDecisionToStatus(parsed.data.decision);
  const trimmedReason = (parsed.data.reason ?? '').trim();

  if (existing.riskLevel === 'High' && nextStatus === 'Approved' && trimmedReason.length === 0) {
    res.status(400).json({
      error: 'Approving a High risk invoice requires a typed reason.',
    });
    return;
  }

  const updated: CaseRecord = {
    ...existing,
    status: nextStatus,
    decisionReason: trimmedReason.length > 0 ? trimmedReason : null,
  };

  store.updateCase(updated);
  console.log(
    `[Decision] case=${updated.id.slice(0, 8)} doc=${updated.invoice.documentNumber ?? 'null'} risk=${updated.riskLevel} status=${updated.status}`
  );
  res.json({ case: toPublicCase(updated) });
});

const TranslateBodySchema = z.object({
  language: z.enum(['hi', 'te']),
});

const translateRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many translation requests. Please wait a few minutes and try again.',
    });
  },
});

apiRouter.post('/cases/:id/translate', translateRateLimiter, async (req, res) => {
  const caseId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = store.getCaseById(caseId);
  if (!existing) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }

  const parsed = TranslateBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid language. Supported values: "hi" (Hindi) or "te" (Telugu).' });
    return;
  }

  if (!existing.explanation || !existing.recommendedAction || !existing.emailDraft) {
    res.status(400).json({ error: 'No agent explanation is available to translate for this case.' });
    return;
  }

  const { language } = parsed.data;
  const cached = existing.translations?.[language];
  if (cached) {
    res.json({ language, translation: cached, cached: true });
    return;
  }

  try {
    const translation = await translateAgentContent(
      {
        explanation: existing.explanation,
        recommendedAction: existing.recommendedAction,
        emailDraft: existing.emailDraft,
      },
      language
    );

    const updated: CaseRecord = {
      ...existing,
      translations: {
        ...(existing.translations ?? {}),
        [language]: translation,
      },
    };
    store.updateCase(updated);
    console.log(`[Translate] case=${existing.id.slice(0, 8)} lang=${language} ok`);
    res.json({ language, translation, cached: false });
  } catch (err) {
    const message = sanitizeErrorMessage(err);
    const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
    res.status(status).json({ error: message });
  }
});

apiRouter.post('/reset', (_req, res) => {
  store.resetCases();
  res.json({ status: 'reset', casesCount: 0 });
});
