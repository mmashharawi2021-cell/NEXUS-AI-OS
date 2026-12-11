'use strict';

// Usage from the repository root: npm run build && node scripts/ollama-smoke.cjs qwen3.5:4b
// Explicit, read-only diagnostic: no project files, automatic downloads or generated code execution.
const TOKEN = 'NEXUS_LOCAL_OK';

async function smoke(model, Provider, timeoutMs = 120_000) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$/.test(model || '') || /cloud/i.test(model)) {
    throw new Error('Provide an installed local model name, not a cloud model.');
  }
  const provider = new Provider(model);
  const reply = await provider.generate(
    `Connectivity test only. Reply with exactly ${TOKEN} and no other text.`,
    AbortSignal.timeout(timeoutMs)
  );
  if (typeof reply !== 'string' || reply.trim() !== TOKEN) {
    throw new Error('The model replied but did not return the expected token. Review model suitability; no workflow was validated.');
  }
  return { model, status: 'PASS', scope: 'local provider round trip only' };
}

async function main(args) {
  if (args.length !== 1 || args[0] === '--help') {
    console.log('Usage: npm run build && node scripts/ollama-smoke.cjs <installed-local-model>');
    return args.length === 1 ? 0 : 2;
  }
  try {
    const { OllamaProvider } = require('../dist/engine.js');
    console.log(JSON.stringify(await smoke(args[0], OllamaProvider), null, 2));
    console.log('This does not validate VS Code activation, workflow quality or generated code.');
    return 0;
  } catch (err) {
    console.error('NEXUS smoke test failed: ' + (err instanceof Error ? err.message : String(err)));
    return 1;
  }
}

module.exports = { smoke };
if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; });
