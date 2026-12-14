// Receipts: a local record of what Hushkey did. Counts and types only,
// never the hidden values themselves. Times are UTC.
import { appendLine, readLines } from './store.js';

const FILE = 'receipts.jsonl';

export function record(entry) {
  appendLine(FILE, { t: new Date().toISOString(), ...entry });
}

export function receipts({ range = 'today', limit = 50 } = {}) {
  let rows = readLines(FILE);
  if (range === 'today') {
    const day = new Date().toISOString().slice(0, 10);
    rows = rows.filter(r => String(r.t).startsWith(day));
  }
  const summary = { calls: rows.length, values_hidden: 0, blocked: 0, by_tool: {} };
  for (const r of rows) {
    summary.values_hidden += r.hidden || 0;
    if (r.blocked) summary.blocked++;
    summary.by_tool[r.tool] = (summary.by_tool[r.tool] || 0) + 1;
  }
  const n = Math.max(1, Math.min(500, Number(limit) || 50));
  return { range, time_zone: 'UTC', summary, recent: rows.slice(-n) };
}
