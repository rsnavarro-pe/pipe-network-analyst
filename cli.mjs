import { readFile } from 'node:fs/promises';
import { solveNetwork } from './solver.mjs';

try {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw new Error('Usage: node cli.mjs <model.json>');
  const model = JSON.parse(await readFile(args[0], 'utf8'));
  console.log(JSON.stringify(await solveNetwork(model), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
