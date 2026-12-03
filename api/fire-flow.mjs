import { analyzeFireFlow } from '../solver.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST /api/fire-flow' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await analyzeFireFlow(body.model, body.options || {});
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({ error: error?.message || 'Fire flow analysis failed' });
  }
}
