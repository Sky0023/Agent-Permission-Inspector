import {analyze, parseConfig, maxConfigBytes} from './inspect.mjs';
import {baseline, proposed} from './sample.mjs';

const get = id => document.getElementById(id);
const fields = ['proposed', 'baseline'];
let report;
let revision = 0;
let downloadUrl;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function label(code) {
  const sentence = code.replaceAll('_', ' ');
  return sentence[0].toUpperCase() + sentence.slice(1);
}

function invalidate() {
  revision++;
  report = null;
  get('results').hidden = true;
  get('report').replaceChildren();
  get('status').textContent = '';
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = undefined;
}

function config(id) {
  try {
    return parseConfig(get(id).value);
  } catch (error) {
    throw Error(label(id) + ' configuration: ' + error.message);
  }
}

function run() {
  invalidate();
  try {
    const hasBaseline = Boolean(get('baseline').value.trim());
    report = analyze(config('proposed'), hasBaseline ? config('baseline') : null);
    const output = get('report');
    if (hasBaseline) {
      output.append(element('h3', 'Changes from baseline'));
      const list = element('ul', '', 'changes');
      for (const change of report.changes) {
        list.append(element('li', change.server + ' · ' + label(change.code)));
      }
      output.append(list.childElementCount ? list : element('p', 'No tracked changes.'));
    }
    output.append(element('h3', 'Configured servers'));
    if (!report.servers.length) output.append(element('p', 'No servers configured.'));
    for (const server of report.servers) {
      const card = element('article', '', 'server');
      card.append(element('h4', server.name), element('p', server.transport + (server.command ? ' · ' + server.command : ''), 'hint'));
      const items = element('ul', '', 'findings');
      for (const finding of server.findings) {
        const item = element('li', '');
        item.append(element('span', finding.level, 'pill ' + finding.level),
          element('span', label(finding.code)), element('code', finding.evidence));
        items.append(item);
      }
      card.append(items);
      for (const [title, values] of [['Configured roots', server.roots], ['Environment variable names', server.envNames]]) {
        if (!values?.length) continue;
        const line = element('p', title + ' ');
        line.append(element('code', values.join(', ')));
        card.append(line);
      }
      output.append(card);
    }
    get('results').hidden = false;
    get('status').textContent = `Inspected ${report.servers.length} server(s).`;
  } catch (error) {
    get('status').textContent = error.message;
  }
}

for (const id of fields) {
  get(id).addEventListener('input', invalidate);
  get(id + '-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    invalidate();
    const selectedRevision = revision;
    try {
      if (file.size > maxConfigBytes) throw Error('Configuration exceeds 1 MiB.');
      const value = await file.text();
      if (revision === selectedRevision) get(id).value = value;
    } catch {
      if (revision === selectedRevision) get('status').textContent = 'Could not load this configuration. Select a JSON file under 1 MiB.';
    }
  });
}

get('inspect').addEventListener('click', run);
get('sample').addEventListener('click', () => {
  get('proposed').value = proposed;
  get('baseline').value = baseline;
  run();
});
get('reset').addEventListener('click', () => {
  fields.forEach(id => { get(id).value = ''; });
  invalidate();
  get('proposed').focus();
});
get('download').addEventListener('click', () => {
  if (!report) return;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], {type: 'application/json'}));
  const link = element('a', '');
  link.href = downloadUrl;
  link.download = 'agent-permission-report.json';
  link.click();
});
