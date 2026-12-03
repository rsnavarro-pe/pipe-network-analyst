import { solveNetwork } from '../solver.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST /api/solve' });
  }
  try {
    const model = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const result = await solveNetwork(model);
    return res.status(200).json(result);
  } catch (error) {
    return res.status(400).json({ error: error?.message || 'Could not solve network' });
  }
}
