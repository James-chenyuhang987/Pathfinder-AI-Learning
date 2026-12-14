const INVALID_SESSION_CODES = new Set([
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "bad_jwt",
]);

export function isMissingSessionError(error) {
  return error?.name === "AuthSessionMissingError";
}

export function isInvalidSessionError(error) {
  return isMissingSessionError(error) || INVALID_SESSION_CODES.has(error?.code);
}

export function withAuthTimeout(operation, timeoutMs = 20000) {
  let timer;
  return Promise.race([
    operation,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(
        new Error("Authentication request timed out."),
        { code: "auth_timeout" },
      )), timeoutMs);
    }),
  ]).finally(() => clearTimeout(timer));
}
