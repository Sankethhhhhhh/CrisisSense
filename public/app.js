import { fields, groupReports, languages, priorities, review } from './rules.js';
import { examples, replayReports, score } from './demo.js';
import { coordinates, renderMap } from './map.js';
import { translated } from './i18n.js';
import { remalDistricts, remalSource } from './remal.js';

const get = id => document.getElementById(id);
const labels = { language: 'Language', location: 'Location', people: 'People', injuries: 'Injuries',
  resources: 'Resources needed', urgency: 'Reported urgency', reason: 'Incident evidence' };
const reports = new Map();
const reportPrefix = 'crisissense.report.';
const editor = get('editor');
const intake = get('intake-dialog');
const locale = get('locale');
const t = label => translated(label, locale.value);
const theme = get('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const themeKey = 'crisissense.theme';
try { theme.value = localStorage.getItem(themeKey) ?? 'system'; }
catch { /* The current theme remains available. */ }
if (!theme.value) theme.value = 'system';

function updateTheme() {
  document.documentElement.dataset.theme = theme.value === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme.value;
  renderMap(get('map'), get('pins'), [...reports.values()]);
}

theme.addEventListener('change', () => {
  try { localStorage.setItem(themeKey, theme.value); }
  catch { /* Keep the selection for this tab. */ }
  updateTheme();
});
systemTheme.addEventListener('change', updateTheme);
updateTheme();
let editing;
let trustResult;
let selectedId;
let pinnedId;
let priorityFilter = 'All reports';
let verificationOnly = false;

function syncReport(key, raw) {
  if (!raw) {
    reports.delete(key.slice(reportPrefix.length));
    return;
  }
  try {
    const report = JSON.parse(raw);
    if (key === reportPrefix + report.id && priorities.includes(report.priority)) reports.set(report.id, report);
  } catch { /* Ignore malformed records. */ }
}

try {
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(reportPrefix))) {
    syncReport(key, localStorage.getItem(key));
  }
} catch { /* Intake remains available when storage is blocked. */ }

addEventListener('storage', event => {
  if (event.key === themeKey) {
    theme.value = event.newValue ?? 'system';
    if (!theme.value) theme.value = 'system';
    updateTheme();
  }
  if (event.key?.startsWith(reportPrefix)) {
    syncReport(event.key, event.newValue);
    render();
  }
});

function save(report) {
  reports.set(report.id, report);
  try {
    localStorage.setItem(reportPrefix + report.id, JSON.stringify(report));
    return true;
  } catch { return false; }
}

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function sourceQuote(report) {
  const quote = element('blockquote');
  const excerpt = report.data.reason;
  const index = excerpt ? report.source.indexOf(excerpt) : -1;
  if (index < 0) quote.textContent = report.source;
  else quote.append(report.source.slice(0, index), element('mark', excerpt),
    report.source.slice(index + excerpt.length));
  return quote;
}

function card(report, duplicates) {
  const article = element('article', undefined, 'evidence-card ' + report.priority.toLowerCase());
  article.id = 'report-' + report.id;
  article.tabIndex = -1;
  const meta = element('div', undefined, 'meta');
  meta.append(element('span', t(report.priority), 'badge'), element('span', t(report.status), 'review-state'));
  if (report.simulated) meta.append(element('small', t(report.scenario === 'remal' ?
    'Cyclone Remal simulation' : 'Simulated report')));
  article.append(meta, element('h3', report.data.location ?? t('Location unknown')),
    element('p', t(report.ranking), 'ranking'));
  if (report.issues.length) article.append(element('p', report.issues.map(t).join(' · '), 'review-warning'));
  article.append(element('h4', t('Citizen message')), sourceQuote(report));
  const details = element('dl');
  for (const [field, label] of Object.entries(labels)) {
    const group = element('div');
    group.append(element('dt', t(label)), element('dd', report.data[field] ?? t('Unknown')));
    details.append(group);
  }
  const confidence = element('div');
  confidence.append(element('dt', t('Extraction confidence')), element('dd', report.data.confidence === null ?
    t('Unknown') : Math.round(report.data.confidence * 100) + '%'));
  details.append(confidence);
  article.append(element('h4', t('Extracted details')), details);
  if (report.suggestions.length) article.append(element('p', t('Suggested response') + ' · ' + report.suggestions.map(t).join(', '), 'response'));
  if (report.history?.length) {
    const history = element('details');
    const events = element('ul');
    for (const event of report.history) {
      events.append(element('li', t(event.action) + ' · ' + new Date(event.at).toLocaleString(locale.value)));
    }
    history.append(element('summary', t('Review history')), events);
    article.append(history);
  }
  if (duplicates.length) {
    const detail = element('details');
    detail.append(element('summary', t('Linked reports') + ' (' + duplicates.length + ')'));
    for (const duplicate of duplicates) detail.append(card(duplicate, []));
    article.append(detail);
  }
  if (report.status !== 'Rejected') {
    const actions = element('div', undefined, 'actions');
    for (const action of ['Confirm', 'Edit', 'Reject']) {
      if (action === 'Confirm' && report.status === 'Confirmed') continue;
      const button = element('button', t(action), action === 'Confirm' ? 'primary' : action === 'Reject' ? 'danger' : '');
      button.addEventListener('click', () => action === 'Edit' ? openEditor(report) : apply(report, action));
      actions.append(button);
    }
    article.append(actions);
  }
  return article;
}

function selectReport(report) {
  pinnedId = report.id;
  render();
  get('report-' + report.id)?.focus();
}

function queueRow([report, ...duplicates]) {
  const button = element('button', undefined, 'queue-row ' + report.priority.toLowerCase());
  button.type = 'button';
  button.id = 'queue-' + report.id;
  button.setAttribute('aria-pressed', String(selectedId === report.id));
  const header = element('span', undefined, 'queue-row-header');
  const meta = element('span', undefined, 'queue-meta');
  header.append(element('span', report.data.location ?? t('Location unknown'), 'queue-location'),
    element('span', t(report.priority), 'badge'));
  meta.append(element('span', t(report.status), report.issues.length ? 'check-status' : ''));
  if (duplicates.length) meta.append(element('span', t('Linked reports') + ' (' + duplicates.length + ')'));
  button.append(header, element('span', report.source, 'queue-excerpt'), meta);
  button.addEventListener('click', () => selectReport(report));
  const row = element('li');
  row.append(button);
  return row;
}

function render() {
  const focusedId = document.activeElement?.id;
  const all = [...reports.values()];
  const active = groupReports(all.filter(report => report.status !== 'Rejected'));
  const rejected = all.filter(report => report.status === 'Rejected');
  const requiresReview = group => group.some(report => report.status === 'Needs human verification');
  const visible = active.filter(group => verificationOnly ? requiresReview(group) :
    priorityFilter === 'All reports' || group[0].priority === priorityFilter);
  const selected = [...visible, ...rejected.map(report => [report])].find(([report]) => report.id === pinnedId) ?? visible[0];
  selectedId = selected?.[0].id;
  const totals = priorities.map(priority => active.filter(([report]) => report.priority === priority).length);
  const scale = Math.max(1, ...totals);
  get('severity-bars').replaceChildren(...priorities.map((priority, index) => {
    const row = element('div', undefined, 'severity-row ' + priority.toLowerCase());
    row.setAttribute('role', 'listitem');
    const meter = element('meter', undefined, 'severity-meter');
    meter.max = scale;
    meter.value = totals[index];
    meter.setAttribute('aria-hidden', 'true');
    row.append(element('span', t(priority)), meter, element('strong', String(totals[index])));
    return row;
  }));
  get('verify-count').textContent = active.filter(requiresReview).length;
  get('verify-filter').setAttribute('aria-pressed', String(verificationOnly));
  get('counts').replaceChildren(...['All reports', ...priorities].map((priority, index) => {
    const total = index ? totals[index - 1] : active.length;
    const button = element('button', undefined, 'count ' + (index ? priority.toLowerCase() : 'all'));
    button.id = 'filter-' + index;
    button.type = 'button';
    button.setAttribute('aria-pressed', String(!verificationOnly && priorityFilter === priority));
    button.append(element('span', t(priority)), element('strong', String(total)));
    button.addEventListener('click', () => {
      pinnedId = undefined;
      verificationOnly = false;
      priorityFilter = priority;
      render();
    });
    return button;
  }));
  const queue = get('queue');
  const list = element('ul', undefined, 'queue-list');
  list.append(...visible.map(queueRow));
  queue.replaceChildren(list);
  if (!visible.length) queue.append(element('p', t(verificationOnly ? 'No reports need verification' : active.length ? 'No reports at this priority' :
    'No active reports. Add messages to begin triage.'), 'empty'));
  if (rejected.length) {
    const archive = element('details', undefined, 'archive');
    const archivedList = element('ul', undefined, 'queue-list');
    archivedList.append(...rejected.map(report => queueRow([report])));
    archive.open = selected?.[0].status === 'Rejected' || Boolean(queue.dataset.archiveOpen);
    archive.addEventListener('toggle', () => { queue.dataset.archiveOpen = archive.open ? 'yes' : ''; });
    archive.append(element('summary', t('Rejected reports') + ' (' + rejected.length + ')'),
      archivedList);
    queue.append(archive);
  }
  get('evidence').replaceChildren(selected ? card(selected[0], selected.slice(1)) :
    element('p', t('Select a report to review its source and extracted details'), 'empty'));
  renderMap(get('map'), get('pins'), all);
  get('map-empty').hidden = !get('map').hidden;
  if (/^(queue|filter|report)-/.test(focusedId ?? '')) get(focusedId)?.focus({ preventScroll: true });
}

get('verify-filter').addEventListener('click', () => {
  pinnedId = undefined;
  verificationOnly = !verificationOnly;
  priorityFilter = 'All reports';
  render();
});

function apply(report, action, edits) {
  const current = reports.get(report.id);
  if (!current) return;
  const next = review(current, action, edits);
  if (action === 'Edit') next.coordinates = coordinates(edits.latitude, edits.longitude, next.data.location);
  const persisted = save(next);
  if (current.id === selectedId) pinnedId = next.id;
  if (current.id === selectedId && next.status !== 'Rejected' && priorityFilter !== 'All reports') {
    priorityFilter = next.priority;
  }
  render();
  const updated = get('report-' + next.id);
  for (let parent = updated?.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
  }
  if (!editor.open) updated?.focus();
  get('feedback').textContent = t(!persisted ? 'Queue could not be saved in this browser.' :
    action === 'Edit' ? 'Report updated. Review and confirm the changes.' :
    action === 'Confirm' ? 'Report confirmed.' : 'Report rejected.');
}

function openEditor(report) {
  editing = report;
  get('edit-error').textContent = '';
  get('edit-fields').replaceChildren(...fields.map(field => {
    const label = element('label', t(labels[field]));
    const input = element(field === 'language' ? 'select' : 'input');
    if (field === 'language') {
      for (const language of ['', ...languages]) {
        const option = element('option', language || t('Unknown'));
        option.value = language;
        input.append(option);
      }
    }
    input.name = field;
    input.maxLength = 1000;
    input.value = report.data[field] ?? '';
    label.append(input);
    return label;
  }));
  get('edit-form').elements.latitude.value = report.coordinates?.lat ?? '';
  get('edit-form').elements.longitude.value = report.coordinates?.lon ?? '';
  editor.showModal();
}

get('edit-form').addEventListener('submit', event => {
  event.preventDefault();
  try { apply(editing, 'Edit', Object.fromEntries(new FormData(event.currentTarget))); }
  catch (error) { get('edit-error').textContent = error.message; return; }
  editor.close();
  get('report-' + editing.id)?.focus();
});
get('cancel').addEventListener('click', () => editor.close());
get('open-intake').addEventListener('click', () => intake.showModal());
get('cancel-intake').addEventListener('click', () => intake.close());

get('sample').addEventListener('click', () => {
  get('messages').value = examples.map(([message]) => message).join('\n');
  get('messages').focus();
});

function lines(text) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

async function requestReports(messages) {
  const token = get('access').value;
  const response = await fetch('/api/triage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify({ messages }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Intake failed. Try again.');
  return result.reports;
}

async function run(button, feedback, work) {
  if (button.disabled) return;
  button.disabled = true;
  feedback.textContent = t('Processing reports…');
  try { await work(); }
  catch (error) { feedback.textContent = t(error.message); }
  finally { button.disabled = false; }
}

function summarize(batch, saved) {
  const manual = batch.filter(report => report.data.confidence === null && !report.simulated).length;
  get('feedback').textContent = saved
    ? t('Reports added') + ' · ' + batch.length + (manual ? ' · ' + t('Awaiting manual triage') + ' · ' + manual : '')
    : t('Queue could not be saved in this browser.');
}

get('intake').addEventListener('submit', event => {
  event.preventDefault();
  const textarea = get('messages');
  const input = textarea.value;
  const button = event.currentTarget.querySelector('[type=submit]');
  run(button, get('intake-feedback'), async () => {
    const batch = await requestReports(lines(input));
    const saved = batch.map(save);
    render();
    summarize(batch, saved.every(Boolean));
    if (textarea.value === input) textarea.value = '';
    get('intake-feedback').textContent = '';
    intake.close();
  });
});

function runReplay(button, scenario) {
  run(button, get('feedback'), async () => {
    const batch = replayReports(scenario);
    if (scenario === 'remal') {
      const heading = get('queue-title');
      heading.tabIndex = -1;
      heading.focus();
    }
    let saved = true;
    for (const report of batch) {
      saved = save(report) && saved;
      render();
      await new Promise(resolve => setTimeout(resolve, 650));
    }
    summarize(batch, saved);
  });
}

get('replay').addEventListener('click', event => runReplay(event.currentTarget, 'default'));
get('open-remal').addEventListener('click', () => {
  const section = get('remal-context');
  location.hash = section.id;
  section.focus({ preventScroll: true });
  section.scrollIntoView();
});
get('remal-replay').addEventListener('click', event => runReplay(event.currentTarget, 'remal'));

function renderRemalTable() {
  const columns = ['District', 'Upazilas', 'Unions and pourashavas', 'People affected',
    'Homes partially damaged', 'Homes fully damaged'];
  const header = element('tr');
  for (const label of columns) {
    const cell = element('th', t(label));
    cell.scope = 'col';
    header.append(cell);
  }
  const number = new Intl.NumberFormat(locale.value);
  get('remal-columns').replaceChildren(header);
  get('remal-districts').replaceChildren(...remalDistricts.map(([name, ...values]) => {
    const row = element('tr');
    const district = element('th', name);
    district.scope = 'row';
    row.append(district, ...values.map(value => element('td', number.format(value))));
    return row;
  }));
}

get('remal-source').href = remalSource;

function renderScore() {
  if (!trustResult) return;
  const { correct, tested, unsupported, emitted, processed } = trustResult;
  const metric = (label, count, total) => t(label) + ' · ' + (total ?
    (100 * count / total).toFixed(1) + '% (' + count + '/' + total + ')' : t('Unknown'));
  get('score-result').textContent = tested ? [
    metric('Field accuracy', correct, tested),
    metric('Hallucination rate', unsupported, emitted),
    t('Reports scored') + ' · ' + processed + '/' + examples.length,
  ].join(' · ') : t('No model results to score.');
}

get('score').addEventListener('click', event => {
  run(event.currentTarget, get('score-result'), async () => {
    trustResult = score(await requestReports(examples.map(([message]) => message)));
    renderScore();
  });
});

get('voice').addEventListener('click', () => {
  const Voice = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const button = get('voice');
  const feedback = get('intake-feedback');
  const unavailable = () => { feedback.textContent = t('Voice input unavailable. Type or paste a message.'); };
  if (!Voice) return unavailable();
  try {
    const recognition = new Voice();
    recognition.lang = { en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN' }[locale.value];
    recognition.onresult = event => {
      const textarea = get('messages');
      const input = [...lines(textarea.value), event.results[0][0].transcript].join('\n');
      textarea.value = input.slice(0, textarea.maxLength);
      feedback.textContent = '';
      textarea.focus();
    };
    recognition.onerror = unavailable;
    recognition.onend = () => { button.disabled = false; };
    recognition.start();
    button.disabled = true;
    feedback.textContent = t('Listening…');
  } catch { unavailable(); }
});

const staticLabels = [...document.querySelectorAll(
  '[data-i18n], main h1, #intake label, #intake button, #editor h2, #editor button',
)].map(node => [node, node.textContent.trim()]);
locale.addEventListener('change', () => {
  document.documentElement.lang = locale.value;
  for (const [node, label] of staticLabels) node.textContent = t(label);
  render();
  renderScore();
  renderRemalTable();
});

render();
renderRemalTable();
