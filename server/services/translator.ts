import { z } from 'zod';
import { config } from '../config.js';
import { LocalizedAgentContent, TranslationLanguage } from '../types.js';
import { getGeminiClient, withSingleRetry } from './gemini.js';

const LANGUAGE_LABELS: Record<TranslationLanguage, string> = {
  hi: 'Hindi (Devanagari script, natural Indian business Hindi)',
  te: 'Telugu (Telugu script, natural Indian business Telugu)',
};

const TRANSLATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    explanation: {
      type: 'string',
      description: 'Accurate, natural business translation of the explanation.',
    },
    recommendedAction: {
      type: 'string',
      description: 'Accurate, natural business translation of the recommended action.',
    },
    emailDraft: {
      type: 'string',
      description: 'Polite, natural business translation of the draft vendor verification email.',
    },
  },
  required: ['explanation', 'recommendedAction', 'emailDraft'],
  additionalProperties: false,
} as const;

const TranslationOutputSchema = z
  .object({
    explanation: z.string().trim().min(1),
    recommendedAction: z.string().trim().min(1),
    emailDraft: z.string().trim().min(1),
  })
  .strict();

export async function translateAgentContent(
  source: LocalizedAgentContent,
  language: TranslationLanguage
): Promise<LocalizedAgentContent> {
  const targetLabel = LANGUAGE_LABELS[language];

  const prompt = [
    `Translate the following PayGuard accounts-payable review texts into ${targetLabel}.`,
    '',
    'CRITICAL RULES:',
    '1. Keep all identifiers, rule codes (R1-R8), invoice/PO numbers, GSTINs, IFSC codes, ₹ amounts, and masked bank accounts (e.g. ••••9876, ••••1234) EXACTLY unchanged.',
    '2. Preserve all security advice verbatim in meaning (especially verifying bank changes using a phone number already on file, never one printed on the invoice, and that the email is only a draft).',
    '3. Do not invent facts or change risk level, flags, or status.',
    '4. Return ONLY valid JSON matching the schema.',
    '',
    'SOURCE JSON:',
    JSON.stringify(source),
  ].join('\n');

  return withSingleRetry(async () => {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: prompt,
      config: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseJsonSchema: TRANSLATION_JSON_SCHEMA,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini returned an empty translation response.');
    }

    const parsed = JSON.parse(text);
    const validated = TranslationOutputSchema.safeParse(parsed);
    if (!validated.success) {
      throw new Error('Translation output failed schema validation.');
    }
    return validated.data;
  }, `Translation (${language})`);
}
