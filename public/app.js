import { duplicateKey, fields, priorities, review } from './rules.js';

const get = id => document.getElementById(id);
const labels = { language: 'Language', location: 'Location', people: 'People', injuries: 'Injuries',
  resources: 'Resources needed', urgency: 'Reported urgency', reason: 'Incident evidence' };
const reports = [];
const editor = get('editor');
let editing;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function card(report, duplicates) {
  const article = element('article', undefined, report.priority.toLowerCase());
  const meta = element('div', undefined, 'meta');
  meta.append(element('span', report.priority, 'badge'), element('strong', report.status));
  article.append(meta, element('p', report.ranking), element('blockquote', report.source));
  if (report.issues.length) article.append(element('p', report.issues.join(' · ')));
  const details = element('dl');
  for (const [field, label] of Object.entries(labels)) {
    const group = element('div');
    group.append(element('dt', label), element('dd', report.data[field] ?? 'Unknown'));
    details.append(group);
  }
  const confidence = element('div');
  confidence.append(element('dt', 'Extraction confidence'), element('dd', report.data.confidence === null ?
    'Unknown' : Math.round(report.data.confidence * 100) + '%'));
  details.append(confidence);
  article.append(details);
  if (report.suggestions.length) article.append(element('p', 'Suggested response · ' + report.suggestions.join(', ')));
  if (duplicates.length) {
    const detail = element('details');
    detail.append(element('summary', duplicates.length + ' linked duplicate reports'));
    for (const duplicate of duplicates) detail.append(card(duplicate, []));
    article.append(detail);
  }
  if (report.status !== 'Rejected') {
    const actions = element('div', undefined, 'actions');
    for (const action of ['Confirm', 'Edit', 'Reject']) {
      if (action === 'Confirm' && report.status === 'Confirmed') continue;
      const button = element('button', action);
      button.addEventListener('click', () => action === 'Edit' ? openEditor(report) : apply(report, action));
      actions.append(button);
    }
    article.append(actions);
  }
  return article;
}

function render() {
  const groups = new Map();
  for (const report of [...reports].sort((a, b) =>
    priorities.indexOf(a.priority) - priorities.indexOf(b.priority) || a.createdAt - b.createdAt)) {
    const key = duplicateKey(report) ?? report.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(report);
  }
  const active = [...groups.values()].filter(([report]) => report.status !== 'Rejected');
  const rejected = reports.filter(report => report.status === 'Rejected');
  get('counts').replaceChildren(...priorities.map(priority => element('div',
    priority + ' ' + active.filter(([report]) => report.priority === priority).length, 'count ' + priority.toLowerCase())));
  const queue = get('queue');
  queue.replaceChildren(...active.map(([report, ...duplicates]) => card(report, duplicates)));
  if (!active.length) queue.append(element('p', 'No active reports. Add messages to begin triage.', 'empty'));
  if (rejected.length) {
    const archive = element('details');
    archive.append(element('summary', 'Rejected reports (' + rejected.length + ')'),
      ...rejected.map(report => card(report, [])));
    queue.append(archive);
  }
}

function apply(report, action, edits) {
  const index = reports.findIndex(item => item.id === report.id);
  reports[index] = review(report, action, edits);
  render();
  get('feedback').textContent = action === 'Edit' ? 'Report updated. Review and confirm the changes.' :
    action === 'Confirm' ? 'Report confirmed.' : 'Report rejected.';
}

function openEditor(report) {
  editing = report;
  get('edit-error').textContent = '';
  get('edit-fields').replaceChildren(...fields.map(field => {
    const label = element('label', labels[field]);
    const input = element('input');
    input.name = field;
    input.maxLength = 1000;
    input.value = report.data[field] ?? '';
    label.append(input);
    return label;
  }));
  editor.showModal();
}

get('edit-form').addEventListener('submit', event => {
  event.preventDefault();
  try { apply(editing, 'Edit', Object.fromEntries(new FormData(event.currentTarget))); }
  catch (error) { get('edit-error').textContent = error.message; return; }
  editor.close();
});
get('cancel').addEventListener('click', () => editor.close());

get('sample').addEventListener('click', () => {
  get('messages').value = [
    'North Ferry Ghat pe 4 log फँस गए, need rescue boat now.',
    'College Road e 2 jon atke ache, pani barche.',
    'At West Shelter we need drinking water.',
    'Paani badh raha hai, help please.',
  ].join('\n');
  get('messages').focus();
});

get('intake').addEventListener('submit', async event => {
  event.preventDefault();
  const textarea = get('messages');
  const messages = textarea.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const button = event.currentTarget.querySelector('[type=submit]');
  button.disabled = true;
  get('feedback').textContent = 'Processing reports…';
  try {
    const token = get('access').value;
    const response = await fetch('/api/triage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify({ messages }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Intake failed. Try again.');
    reports.push(...result.reports);
    if (textarea.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n') === messages.join('\n')) {
      textarea.value = '';
    }
    render();
    const manual = result.reports.filter(report => report.data.confidence === null).length;
    get('feedback').textContent = result.reports.length + ' added. ' +
      (manual ? manual + ' awaiting manual triage because AI is unavailable.' : '');
  } catch (error) { get('feedback').textContent = error.message; }
  finally { button.disabled = false; }
});

render();
