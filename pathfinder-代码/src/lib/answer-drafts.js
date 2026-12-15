function storageKey(userId, recordId) {
  return "pathfinder:answers:v1:" + userId + ":" + recordId;
}

// Restore refreshes without keeping answers after the browser tab closes.
export function readAnswers(userId, recordId) {
  if (!userId || !recordId) return null;
  try {
    const draft = JSON.parse(sessionStorage.getItem(storageKey(userId, recordId)) || "null");
    return Array.isArray(draft?.basic) && Array.isArray(draft?.advanced) ? draft : null;
  } catch {
    return null;
  }
}

export function writeAnswers(userId, recordId, answers) {
  if (!userId || !recordId) return false;
  try {
    const key = storageKey(userId, recordId);
    if (answers) sessionStorage.setItem(key, JSON.stringify(answers));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
