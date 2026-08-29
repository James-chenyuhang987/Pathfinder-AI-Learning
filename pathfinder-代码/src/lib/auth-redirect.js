const AUTH_ERROR_PARAMS = [
  "error",
  "error_code",
  "error_description",
  "error_uri",
];

let pendingAuthRedirectError = null;

function getAuthErrorParams() {
  const hash = window.location.hash;
  if (hash && !hash.startsWith("#/")) {
    const hashParams = new URLSearchParams(hash.slice(1));
    if (hashParams.has("error") || hashParams.has("error_code")) {
      return hashParams;
    }
  }

  const queryParams = new URLSearchParams(window.location.search);
  if (queryParams.has("error") || queryParams.has("error_code")) {
    return queryParams;
  }

  return null;
}

export function captureAuthRedirectError() {
  if (typeof window === "undefined") {
    return;
  }

  const errorParams = getAuthErrorParams();
  if (!errorParams) {
    return;
  }

  pendingAuthRedirectError = {
    code: errorParams.get("error_code") || errorParams.get("error") || "unknown",
  };

  const cleanQuery = new URLSearchParams(window.location.search);
  AUTH_ERROR_PARAMS.forEach((param) => cleanQuery.delete(param));

  const search = cleanQuery.toString();
  const route = window.location.hash.startsWith("#/")
    ? window.location.hash
    : "#/Dashboard";
  const cleanUrl = `${window.location.pathname}${search ? `?${search}` : ""}${route}`;

  window.history.replaceState(window.history.state, "", cleanUrl);
}

export function consumeAuthRedirectError() {
  const error = pendingAuthRedirectError;
  pendingAuthRedirectError = null;
  return error;
}
