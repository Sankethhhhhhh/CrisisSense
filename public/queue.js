import { groupReports, priorities } from './rules.js';

export const allPriorities = 'All reports';
export const verificationFilter = 'Needs human verification';

export function buildQueue(reports, filter, pinnedId) {
  const rejected = reports.filter(report => report.status === 'Rejected');
  const active = groupReports(reports.filter(report => report.status !== 'Rejected'));
  const totals = Object.fromEntries(priorities.map(priority => [priority, 0]));
  const visible = [];
  let verificationCount = 0;

  for (const group of active) {
    const priority = group[0].priority;
    const flagged = group.findIndex(report => report.status === verificationFilter);
    totals[priority]++;
    if (flagged !== -1) verificationCount++;
    if (filter === verificationFilter && flagged !== -1) {
      visible.push(flagged === 0 ? group : [group[flagged], ...group.filter((_, index) => index !== flagged)]);
    } else if (filter === allPriorities || filter === priority) {
      visible.push(group);
    }
  }

  const archivedSelection = rejected.find(report => report.id === pinnedId);
  const selected = archivedSelection ? [archivedSelection] :
    visible.find(([report]) => report.id === pinnedId) ?? visible[0];
  return { activeCount: active.length, rejected, visible, totals, verificationCount, selected };
}
