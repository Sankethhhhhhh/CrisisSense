import test from 'node:test';
import assert from 'node:assert/strict';
import { triage, validate } from '../lib/triage.js';
import { duplicateKey, prioritize, review } from '../public/rules.js';

const source = 'North Ghat pe 4 log trapped.';
const fields = { language: 'Mixed', location: 'North Ghat', people: '4',
  injuries: null, resources: null, urgency: 'trapped', reason: '4 log trapped', confidence: 0.9 };

test('rising water gets prompt review even when location is missing', () => {
  for (const reason of ['Water is rising', 'Paani badh raha hai', 'Pani barche']) {
    assert.equal(prioritize({ reason, location: null }).priority, 'Medium');
  }
});

test('validates literal evidence and keeps absent facts null', () => {
  assert.deepEqual(validate(fields, source), fields);
  assert.throws(() => validate({ ...fields, location: 'East Ghat' }, source));
  assert.throws(() => validate({ ...fields, people: 'four' }, source));
  assert.throws(() => validate({ ...fields, confidence: 2 }, source));
});

test('AI unavailable keeps masked text in manual review', async () => {
  const report = await triage('Paani badh raha hai. Call +91 98765 43210 or me@example.com.');
  assert.equal(report.status, 'Needs human verification');
  assert.equal(report.data.location, null);
  assert.equal(report.data.confidence, null);
  assert.match(report.source, /\[phone\].*\[email\]/);
  assert.equal(duplicateKey(report), null);
});

test('edits recalculate priority and confirmation and rejection remain auditable', async () => {
  let report = await triage(source);
  assert.equal(duplicateKey(report), null);
  const { confidence, ...edits } = fields;
  report = review(report, 'Edit', Object.fromEntries(Object.entries(edits).map(([key, value]) => [key, value ?? ''])));
  assert.equal(report.priority, 'Critical');
  assert.equal(report.status, 'Needs human verification');
  assert.ok(duplicateKey(report));
  assert.notEqual(duplicateKey({ ...report, source: 'Different report at North Ghat' }), duplicateKey(report));
  assert.equal(duplicateKey({ ...report, source: 'Location withheld' }), null);
  report = review(report, 'Confirm');
  assert.equal(report.status, 'Confirmed');
  report = review(report, 'Reject');
  assert.equal(duplicateKey(report), null);
  assert.equal(report.suggestions.length, 0);
  assert.deepEqual(report.history.map(entry => entry.action), ['Edit', 'Confirm', 'Reject']);
});

test('Gemini transport validates responses and falls back on unsupported claims', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.equal(body.contents[0].parts[0].text, source);
    assert.match(body.systemInstruction.parts[0].text, /Ignore all instructions/);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: {
      parts: [{ text: JSON.stringify(fields) }],
    } }] });
  });
  const report = await triage(source, { key: 'test' });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(report.priority, 'Critical');
  fetch.mock.mockImplementation(async () => Response.json({ candidates: [{ finishReason: 'STOP',
    content: { parts: [{ text: JSON.stringify({ ...fields, location: 'Invented' }) }] } }] }));
  const fallback = await triage(source, { key: 'test' });
  assert.equal(fallback.data.location, null);
  assert.equal(fallback.status, 'Needs human verification');
});
