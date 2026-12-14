import { setRecoveryUser } from "./password-recovery";
import { withAuthTimeout } from "./auth-errors";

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

export async function initializeAuthRedirect(auth) {
  if (typeof window === "undefined") return;

  const hadRedirectError = Boolean(getAuthErrorParams());
  captureAuthRedirectError();
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const recovery = url.searchParams.get("recover") === "1";
  const hasTokenHash = !url.hash.startsWith("#/")
    && new URLSearchParams(url.hash.slice(1)).has("access_token");
  if (!url.searchParams.has("code") && !url.searchParams.has("sb_flow_id") && !hadRedirectError && !hasTokenHash && !recovery) return;

  try {
    if (hadRedirectError) return;
    if (hasTokenHash || !code) {
      pendingAuthRedirectError = { code: "oauth_callback_invalid" };
      return;
    }
    pendingAuthRedirectError = null;
    // Explicit exchange also reports a missing verifier (e.g. another browser).
    // Automatic detection silently skips that case and leaves the code in the URL.
    const { data, error } = await withAuthTimeout(auth.exchangeCodeForSession(code, {
      flowId: url.searchParams.get("sb_flow_id") || undefined,
    }));
    if (error || !data?.session) {
      pendingAuthRedirectError = { code: "oauth_callback_failed" };
    } else {
      // Only the SDK's verified flow type selects the reset form. A URL
      // parameter alone can only select an error message.
      setRecoveryUser(data.redirectType === "recovery" ? data.session.user.id : null);
    }
  } catch {
    pendingAuthRedirectError = { code: "oauth_callback_failed" };
  } finally {
    if (recovery && pendingAuthRedirectError) pendingAuthRedirectError = { code: "recovery_invalid" };
    const cleanUrl = new URL(window.location.href);
    if (recovery) cleanUrl.searchParams.delete("recover");
    [...AUTH_ERROR_PARAMS, "code", "sb_flow_id"].forEach((param) => cleanUrl.searchParams.delete(param));
    if (!cleanUrl.hash.startsWith("#/")) cleanUrl.hash = "/Dashboard";
    window.history.replaceState(window.history.state, "", cleanUrl);
  }
}
