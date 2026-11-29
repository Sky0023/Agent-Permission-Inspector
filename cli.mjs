import {open} from 'node:fs/promises';
import {analyze, parseConfig, maxConfigBytes} from './dist/inspect.mjs';

async function readConfig(path) {
  const file = await open(path, 'r');
  try {
    if (!(await file.stat()).isFile()) throw Error('Select a regular file.');
    const stream = file.createReadStream({end: maxConfigBytes, autoClose: false});
    const parts = [];
    for await (const chunk of stream) parts.push(chunk);
    const bytes = Buffer.concat(parts);
    if (bytes.length > maxConfigBytes) throw Error('Configuration exceeds 1 MiB.');
    return parseConfig(bytes.toString('utf8'));
  } finally {
    await file.close();
  }
}

const [current, option, baseline, ...rest] = process.argv.slice(2);
if (!current || rest.length || (option !== undefined && (option !== '--baseline' || !baseline))) {
  console.error('Usage: node cli.mjs CONFIG.json [--baseline BASELINE.json]');
  process.exitCode = 2;
} else {
  try {
    const report = analyze(await readConfig(current), baseline ? await readConfig(baseline) : null);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error.code ? 'Could not read configuration file.' : error.message);
    process.exitCode = 1;
  }
}
