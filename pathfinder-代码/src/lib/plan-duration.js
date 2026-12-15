// Duration is stored as text in older plans. Avoid guessing a deadline for
// free-form text, but recognize unambiguous day, week and month counts.
export function plannedDays(plan) {
  const duration = String(plan?.total_duration || "").trim().toLowerCase();
  const match = duration.match(/^(\d+)\s*(days?|weeks?|months?|天|日|周|星期|个月|月)?(?:\s*\([^)]*\)|\s*（[^）]*）)?$/);
  if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) <= 0) return null;
  const count = Number(match[1]);
  const unit = match[2] || "days";
  if (/^(week|周|星期)/.test(unit)) return count * 7;
  if (/^(month|个月|月)/.test(unit)) {
    const start = new Date(plan.start_date + "T00:00:00Z");
    if (Number.isNaN(start.getTime())) return null;
    const end = new Date(start);
    end.setUTCMonth(start.getUTCMonth() + count, 1);
    const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0));
    end.setUTCDate(Math.min(last.getUTCDate(), start.getUTCDate()));
    return Math.round((end.getTime() - start.getTime()) / 86400000) || null;
  }
  return count;
}

export function planFinished(plan, record) {
  const days = plannedDays(plan);
  return Boolean(days && record?.status === "completed" && record.day_number >= days);
}
