import { instructions, version } from '../prompts/extractor-v1.js';
import { audit, facts, fields, languages, mask, plan, prioritize } from '../public/rules.js';

export function validate(raw, source) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== fields.length + 1 ||
    (raw.language !== null && !languages.includes(raw.language)) ||
    !Number.isFinite(raw.confidence) || raw.confidence < 0 || raw.confidence > 1) {
    throw new Error('Invalid extraction');
  }
  const result = { language: raw.language, confidence: raw.confidence };
  for (const field of facts) {
    const value = raw[field];
    if (value === null) {
      result[field] = null;
      continue;
    }
    if (typeof value !== 'string' || !value.trim() || !source.includes(value) ||
        (field === 'people' && !/^\d{1,7}$/.test(value))) throw new Error('Unsupported extraction');
    result[field] = value;
  }
  return result;
}

const schema = {
  type: 'object',
  properties: {
    language: { anyOf: [{ type: 'string', enum: languages }, { type: 'null' }] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    ...Object.fromEntries(facts.map(field => [field, { type: ['string', 'null'] }])),
  },
  required: [...fields, 'confidence'],
  additionalProperties: false,
};

async function extract(source, key, model) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(7000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: 'user', parts: [{ text: source }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', responseJsonSchema: schema },
    }),
  });
  if (!response.ok) throw new Error('Extraction unavailable');
  const { candidates } = await response.json();
  const candidate = candidates?.[0];
  if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete extraction');
  return validate(JSON.parse(candidate.content.parts.filter(part => !part.thought)
    .map(part => part.text).join('')), source);
}

export async function triage(message, { key, model = 'gemini-3.5-flash-lite' } = {}) {
  const source = mask(message.trim());
  let data = { ...Object.fromEntries(fields.map(field => [field, null])), confidence: null };
  if (key) {
    try { data = await extract(source, key, model); } catch { /* Manual review preserves the report. */ }
  }
  const rank = prioritize(data);
  const issues = audit(source, data);
  const status = issues.length ? 'Needs human verification' : 'Ready for review';
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), source, data, ...rank, issues, status,
    suggestions: plan(data, rank.priority, status), versions: [version, 'rules-v2'],
  };
}
