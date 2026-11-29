// A finished attempt can succeed, find no readable menu, or fail. A budget pause is unfinished.
export function summarizePreparation(placeIds, preparations) {
  const ids = [...new Set(placeIds)];
  const result = { total: ids.length, ready: 0, unavailable: 0, failed: 0, waiting: 0, pending: 0 };
  for (const id of ids) {
    const status = preparations.get(id)?.status;
    if (status === 'ready') result.ready += 1;
    else if (status === 'unavailable') result.unavailable += 1;
    else if (['failed', 'budget_input_too_large'].includes(status)) result.failed += 1;
    else if (['waiting_for_budget', 'budget_setup_required', 'busy', 'setup_required'].includes(status)) result.waiting += 1;
    else result.pending += 1;
  }
  result.finished = result.ready + result.unavailable + result.failed;
  result.complete = result.total > 0 && result.finished === result.total;
  return result;
}

export function preparationSummaryText(summary) {
  if (!summary?.total) return '';
  if (summary.complete) return `Menu analysis finished: ${summary.finished}/${summary.total} restaurants — ${summary.ready} ready, ${summary.unavailable} unavailable, ${summary.failed} failed.`;
  if (summary.waiting && !summary.pending) return `Menu analysis paused: ${summary.finished}/${summary.total} finished; ${summary.waiting} waiting.`;
  return `Menu analysis: ${summary.finished}/${summary.total} restaurants finished.${summary.waiting ? ` ${summary.waiting} waiting.` : ''}`;
}
