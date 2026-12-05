import { instructions, version } from '../prompts/extractor-v2.js';
import { audit, containsFabricationCue, facts, fields, languages, mask, plan, prioritize } from '../public/rules.js';

function hasPeopleCount(source, value) {
  if (!/^\d{1,7}$/.test(value)) return false;
  const person = '(?:people|persons?|residents?|adults?|children|kids?|victims?|log|jon|jaan|जन|लोग|व्यक्ति|बच्चे|জন|মানুষ|লোক|শিশু)(?![\\p{L}\\p{M}])';
  const count = new RegExp('(?<![\\p{L}\\p{N}])(?<!\\d[.,])' + value + '\\s*' + person, 'iu');
  return count.test(source);
}

export function validate(raw, source) {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== fields.length + 1 ||
    (raw.language !== null && !languages.includes(raw.language)) ||
    !Number.isFinite(raw.confidence) || raw.confidence < 0 || raw.confidence > 1) {
    throw new Error('Invalid extraction');
  }
  const withheld = containsFabricationCue(source);
  const result = { language: raw.language, confidence: withheld ? Math.min(raw.confidence, 0.25) : raw.confidence };
  for (const field of facts) {
    const value = raw[field];
    if (value !== null && typeof value !== 'string') throw new Error('Invalid extraction');
    if (withheld || value === null) {
      result[field] = null;
      continue;
    }
    if (!value.trim() || !source.includes(value) || /\[(?:phone|email|name)\]/i.test(value) ||
        (field === 'people' && !hasPeopleCount(source, value))) throw new Error('Unsupported extraction');
    result[field] = value;
  }
  if (result.language === 'Mixed' && result.location) {
    const prose = source.replace(result.location, ' ').normalize('NFKC').toLowerCase();
    const words = prose.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
    const bengali = /^(?:e|te|jon|atke|ache|achhe|achi|achhi|pani|barche|bondi|dubchhe|dorkar|lage|beshi)$/;
    if (words.some(word => /^(?:jon|atke|achhe|bondi|dubchhe|dorkar)$/.test(word)) &&
        words.every(word => bengali.test(word))) result.language = 'Bengali';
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
    suggestions: plan(data, rank.priority, status), versions: [version, 'rules-v4'],
  };
}
