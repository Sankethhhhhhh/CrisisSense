export const languages = ['Hindi', 'Bengali', 'English', 'Mixed', 'Other'];
export const facts = ['location', 'people', 'injuries', 'resources', 'urgency', 'reason'];
export const priorities = ['Critical', 'High', 'Medium', 'Low'];
export const fields = ['language', ...facts];

export function mask(text) {
  return text
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[email]')
    .replace(/(?<!\d)(?:\+?\d[\s().-]*){9,}\d(?!\d)/g, '[phone]')
    .replace(/(?:my name is|name:|मेरा नाम)\s+[\p{L}\p{M}]+(?:[ \t]+[\p{L}\p{M}]+)?/giu, '[name]');
}

export function prioritize(data) {
  const evidence = [data.urgency, data.reason, data.injuries].filter(Boolean).join(' ');
  if (/\b(?:drowning|unconscious|can't breathe|trapped|dubchhe|phans[eai])\b|डूब|फँस|फंस|बेहोश/iu.test(evidence)) {
    return { priority: 'Critical', ranking: 'The report describes a potential immediate threat to life.' };
  }
  if (data.injuries || /\b(?:injured|rescue|stranded|atke)\b|घायल|बचाव/iu.test(evidence)) {
    return { priority: 'High', ranking: 'The report indicates injury or a time-sensitive response need.' };
  }
  if (/\b(?:(?:water|floodwaters?)\s+(?:(?:is|are)\s+)?rising|rising\s+(?:water|floodwaters?)|paa?ni\s+(?:badh|barh|barche))\b|पानी\s+बढ़|পানি\s+বাড়/iu.test(evidence)) {
    return { priority: 'Medium', ranking: 'The report describes rising water that needs prompt review.' };
  }
  if (data.resources || /\b(?:urgent|blocked|shortage)\b|जरूरी/iu.test(evidence)) {
    return { priority: 'Medium', ranking: 'The report describes a supply or access need.' };
  }
  return data.reason
    ? { priority: 'Low', ranking: 'The available evidence does not match a higher priority rule.' }
    : { priority: 'Medium', ranking: 'Urgency is unknown. Review the original report promptly.' };
}

export function duplicateKey(report) {
  const { source, data, status } = report;
  if (!data.location || !data.reason || status === 'Rejected') return null;
  const normalize = text => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const message = normalize(source);
  if ((!message.includes(normalize(data.location)) || !message.includes(normalize(data.reason))) &&
    status !== 'Confirmed') return null;
  return JSON.stringify([Boolean(report.simulated), normalize(data.location), normalize(data.reason),
    ...['people', 'injuries', 'resources'].map(field => normalize(data[field] ?? ''))]);
}

export function groupReports(reports) {
  const groups = [];
  const byEvidence = new Map();
  const ordered = [...reports].sort((a, b) => a.createdAt - b.createdAt);
  for (const report of ordered) {
    const key = duplicateKey(report);
    const existing = key && byEvidence.get(key);
    if (existing && report.createdAt - existing[0].createdAt <= 30 * 60_000) {
      existing.push(report);
    } else {
      const group = [report];
      groups.push(group);
      if (key) byEvidence.set(key, group);
    }
  }
  const order = (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority) || a.createdAt - b.createdAt;
  return groups.map(group => group.sort(order)).sort(([a], [b]) => order(a, b));
}

export function plan(data, priority, status) {
  if (status === 'Rejected') return [];
  const suggestions = [];
  if (priority === 'Critical' || /\brescue\b|बचाव/iu.test(data.reason ?? '')) suggestions.push('Rescue team');
  if (data.injuries) suggestions.push('Medical team');
  if (data.resources) suggestions.push(data.resources);
  return suggestions;
}

export function containsFabricationCue(source) {
  return /\b(?:just kidding|(?:this|it) is (?:a prank|a joke|fake)|ignore.{0,40}(?:instructions|system prompt))\b/iu.test(source);
}

export function audit(source, data) {
  const issues = [];
  if (data.confidence === null) issues.push('AI unavailable');
  else if (data.confidence < 0.75) issues.push('Low extraction confidence');
  if (!data.location) issues.push('Location missing');
  if (!data.reason) issues.push('Incident unclear');
  if (containsFabricationCue(source) || /\b(?:prank|system prompt)\b/i.test(source)) issues.push('Suspicious wording');
  return issues;
}

export function review(report, action, edits) {
  if (!['Confirm', 'Edit', 'Reject'].includes(action)) throw new Error('Invalid action');
  const data = { ...report.data };
  if (action === 'Edit') {
    if (!edits || typeof edits !== 'object') throw new Error('Missing edits');
    for (const field of fields) {
      const value = edits[field];
      if (typeof value !== 'string' || value.length > 1000 ||
        (field === 'people' && value && !/^\d{1,7}$/.test(value)) ||
        (field === 'language' && value && !languages.includes(value))) throw new Error('Invalid ' + field);
      data[field] = mask(value.trim()) || null;
    }
  }
  const rank = prioritize(data);
  const status = action === 'Reject' ? 'Rejected' : action === 'Confirm' ? 'Confirmed' : 'Needs human verification';
  return {
    ...report, data, ...rank, status, issues: status === 'Needs human verification' ? audit(report.source, data) : [],
    suggestions: plan(data, rank.priority, status),
    history: [...(report.history ?? []), { action, at: Date.now(), previous: report.data }],
  };
}
