import { timingSafeEqual } from 'node:crypto';
import { triage } from '../lib/triage.js';

const limit = 6;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const key = process.env.GEMINI_API_KEY;
  const token = process.env.TRIAGE_ACCESS_TOKEN;
  if (key && !token) return res.status(503).json({ error: 'Set an access code to enable Gemini intake.' });
  if (token) {
    const expected = Buffer.from('Bearer ' + token);
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.status(401).json({ error: 'Enter the operator access code.' });
    }
  }
  const messages = req.body?.messages;
  if (!Array.isArray(messages) || !messages.length || messages.length > limit ||
    messages.some(message => typeof message !== 'string' || !message.trim() || message.length > 2000)) {
    return res.status(400).json({ error: 'Enter 1–6 reports of up to 2,000 characters each.' });
  }
  const reports = await Promise.all(messages.map(message => triage(message, { key, model: process.env.GEMINI_MODEL })));
  return res.status(200).json({ reports });
}
