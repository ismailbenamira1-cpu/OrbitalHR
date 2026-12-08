export const MAX_RECORDED_STAY_DAYS = 365;

const millisecondsPerDay = 86400000;

export function utcStayDate(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

// Stored days are the total as of the anchor date. Only an ongoing stay has an anchor.
export function countStayDays(recordedDays, countingFrom, today = utcStayDate()) {
  if (!countingFrom || !Number.isSafeInteger(recordedDays) || recordedDays < 0 || recordedDays >= MAX_RECORDED_STAY_DAYS) return recordedDays;
  const elapsed = (Date.parse(today) - Date.parse(countingFrom)) / millisecondsPerDay;
  if (!Number.isSafeInteger(elapsed) || elapsed <= 0) return recordedDays;
  return Math.min(MAX_RECORDED_STAY_DAYS, recordedDays + elapsed);
}
