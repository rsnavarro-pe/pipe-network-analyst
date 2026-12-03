import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { analyzeFireFlow, compareDdaPda, solveEpsNetwork, solveNetwork } from './solver.mjs';

const assets = new Map([
  ['/', ['web/index.html', 'text/html; charset=utf-8']],
  ['/editor.css', ['web/editor.css', 'text/css; charset=utf-8']],
  ['/editor.mjs', ['web/editor.mjs', 'text/javascript; charset=utf-8']],
  ['/graphics.mjs', ['web/graphics.mjs', 'text/javascript; charset=utf-8']],
  ['/results-report.mjs', ['web/results-report.mjs', 'text/javascript; charset=utf-8']],
  ['/pdf-lib.mjs', ['node_modules/pdf-lib/dist/pdf-lib.esm.min.js', 'text/javascript; charset=utf-8']],
  ['/project.mjs', ['web/project.mjs', 'text/javascript; charset=utf-8']],
  ['/history.mjs', ['web/history.mjs', 'text/javascript; charset=utf-8']],
  ['/units.mjs', ['web/units.mjs', 'text/javascript; charset=utf-8']],
  ['/profile-chart.mjs', ['web/profile-chart.mjs', 'text/javascript; charset=utf-8']],
  ['/inp-io.mjs', ['web/inp-io.mjs', 'text/javascript; charset=utf-8']],
  ['/net-to-inp.mjs', ['web/net-to-inp.mjs', 'text/javascript; charset=utf-8']],
  ['/imported-layouts.mjs', ['web/imported-layouts.mjs', 'text/javascript; charset=utf-8']],
  ['/fittings.mjs', ['fittings.mjs', 'text/javascript; charset=utf-8']],
  ['/pipe-catalog.mjs', ['pipe-catalog.mjs', 'text/javascript; charset=utf-8']],
  ['/fluid-catalog.mjs', ['fluid-catalog.mjs', 'text/javascript; charset=utf-8']],
  ['/orifice-sizing.mjs', ['orifice-sizing.mjs', 'text/javascript; charset=utf-8']],
  ['/api/example', ['models/six-pipe-loop.json', 'application/json; charset=utf-8']],
  ['/api/example/single-pipe', ['models/single-pipe.json', 'application/json; charset=utf-8']],
  ['/api/example/three-reservoir', ['models/three-reservoir.json', 'application/json; charset=utf-8']],
  ['/api/example/parallel-pumps', ['models/parallel-pumps.json', 'application/json; charset=utf-8']],
  ['/api/example/prv-case-42', ['models/prv-case-42.json', 'application/json; charset=utf-8']],
  ['/api/example/bpv-case-44', ['models/bpv-case-44.json', 'application/json; charset=utf-8']],
  ['/api/example/fcv-common-10', ['models/fcv-common-10.json', 'application/json; charset=utf-8']],
  ['/api/example/closed-loop-common-13', ['models/closed-loop-common-13.json', 'application/json; charset=utf-8']],
  ['/api/example/fluid-zones-common-14', ['models/fluid-zones-common-14.json', 'application/json; charset=utf-8']],
  ['/api/example/submerged-pump-common-15', ['models/submerged-pump-common-15.json', 'application/json; charset=utf-8']],
  ['/api/example/vertical-pump-common-16', ['models/vertical-pump-common-16.json', 'application/json; charset=utf-8']],
  ['/api/example/orifices-common-17', ['models/orifices-common-17.json', 'application/json; charset=utf-8']],
  ['/api/example/orifices-auto-common-18', ['models/orifices-auto-common-18.json', 'application/json; charset=utf-8']],
  ['/api/example/tank-fixed-demand-general-02', ['models/tank-fixed-demand-general-02.json', 'application/json; charset=utf-8']],
  ['/api/example/gravity-outlets-general-03', ['models/gravity-outlets-general-03.json', 'application/json; charset=utf-8']],
  ['/api/example/pipe-replacement-general-11', ['models/pipe-replacement-general-11.json', 'application/json; charset=utf-8']],
  ['/api/example/iso-05-water-distribution', ['models/iso-05-water-distribution.json', 'application/json; charset=utf-8']],
  ['/api/example/iso-07-fire-protection', ['models/iso-07-fire-protection.json', 'application/json; charset=utf-8']],
  ['/api/example/iso-08-water-mist', ['models/iso-08-water-mist.json', 'application/json; charset=utf-8']],
  ['/api/example/fire-hydrant-flow-test', ['models/fire-hydrant-flow-test.json', 'application/json; charset=utf-8']],
  ['/api/example/epanet-net1', ['models/epanet-net1.json', 'application/json; charset=utf-8']],
  ['/api/example/epanet-net2', ['models/epanet-net2.json', 'application/json; charset=utf-8']],
  ['/api/example/epanet-net3', ['models/epanet-net3.json', 'application/json; charset=utf-8']],
  ['/api/example/epanet-net4', ['models/epanet-net4.json', 'application/json; charset=utf-8']],
  ['/api/example/demo-1', ['models/demo-1.json', 'application/json; charset=utf-8']],
  ['/api/example/kypipe-example-2', ['models/kypipe-example-2.json', 'application/json; charset=utf-8']],
  ['/api/example/kypipe-example-5', ['models/kypipe-example-5.json', 'application/json; charset=utf-8']],
  ['/api/example/kypipe-example-8', ['models/kypipe-example-8.json', 'application/json; charset=utf-8']],
]);
const maxRequestBytes = 1024 * 1024;
const port = Number(process.argv[2] ?? 4173);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('Provide a port between 0 and 65535');
}

function send(response, status, data, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(data);
}

function sendError(response, status, message) {
  send(response, status, JSON.stringify({ error: message }));
}

async function handleSolve(request, response, runner = solveNetwork) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return sendError(response, 415, 'Send the model as application/json');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxRequestBytes) {
      request.resume();
      return sendError(response, 413, 'Model exceeds the 1 MB request limit');
    }
    chunks.push(chunk);
  }
  let model;
  try {
    model = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return sendError(response, 400, 'Model must be valid JSON');
  }
  try {
    send(response, 200, JSON.stringify(await runner(model)));
  } catch (error) {
    sendError(response, 422, error.message);
  }
}

const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  try {
    const asset = assets.get(path);
    if (request.method === 'GET' && asset) {
      const [file, type] = asset;
      return send(response, 200, await readFile(new URL(file, import.meta.url)), type);
    }
    if (request.method === 'POST' && path === '/api/solve') {
      return await handleSolve(request, response, solveNetwork);
    }
    if (request.method === 'POST' && path === '/api/solve-eps') {
      return await handleSolve(request, response, solveEpsNetwork);
    }
    if (request.method === 'POST' && path === '/api/fire-flow') {
      return await handleSolve(request, response, (payload) => analyzeFireFlow(payload.model ?? payload, payload.options));
    }
    if (request.method === 'POST' && path === '/api/pda-compare') {
      return await handleSolve(request, response, (payload) => compareDdaPda(payload.model ?? payload, payload.options));
    }
    sendError(response, 404, 'Page or endpoint not found');
  } catch (error) {
    console.error(error);
    if (!response.headersSent) sendError(response, 500, 'The local editor encountered an error');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is in use. Start the editor with another port, such as 4174.`
    : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Pipe Network Editor is running at http://127.0.0.1:${server.address().port}`);
});
