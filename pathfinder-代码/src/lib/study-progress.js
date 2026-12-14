// The lesson service stamps each record with its UTC day. All clients need
// the same boundary for streaks and reminders, including teachers abroad.
export function checkInDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

// A learner can complete several lessons on one day. Today's lesson is
// optional until the end of the day, but a gap before yesterday ends a streak.
export function studyStreak(records, today = new Date()) {
  const dates = new Set(records.filter((record) => record.status === "completed" && record.date)
    .map((record) => record.date));
  const cursor = new Date(today);
  if (!dates.has(checkInDay(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let days = 0;
  while (dates.has(checkInDay(cursor))) {
    days++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return days;
}

// Review-only lessons have no advanced score. A recorded zero is a real score.
export function averageScore(scores) {
  const graded = scores.filter(Number.isFinite);
  return graded.length ? Math.round(graded.reduce((sum, score) => sum + score, 0) / graded.length) : null;
}

export function overallScore(record) {
  return record.overall_accuracy ?? record.basic_accuracy;
}
