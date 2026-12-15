// This tab-local value controls only which form the user sees. The Auth
// server verifies the PKCE code and authorizes the actual password update.
const key = "pathfinder:recovery:v1";
let currentId = null;

export function recoveryUser() {
  try { return sessionStorage.getItem(key) || currentId; }
  catch { return currentId; }
}

export function setRecoveryUser(userId) {
  currentId = userId || null;
  try {
    if (currentId) sessionStorage.setItem(key, currentId);
    else sessionStorage.removeItem(key);
  } catch { /* The current page can still complete the recovery. */ }
}
