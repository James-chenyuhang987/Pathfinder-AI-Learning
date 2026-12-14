import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeAuthRedirectError, initializeAuthRedirect } from "../src/lib/auth-redirect";

import { recoveryUser, setRecoveryUser } from "../src/lib/password-recovery";

const auth = { exchangeCodeForSession: vi.fn() };

beforeEach(() => {
  auth.exchangeCodeForSession.mockReset();
  setRecoveryUser(null);
  consumeAuthRedirectError();
  window.history.replaceState(null, "", "/");
});
afterEach(() => vi.useRealTimers());

describe("OAuth callback", () => {
  it("exchanges the code once and preserves an existing route and unrelated query", async () => {
    window.history.replaceState(null, "", "/?code=one-time-code&sb_flow_id=flow-1&lang=zh#/Profile");
    auth.exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: "a" } } }, error: null });
    await initializeAuthRedirect(auth);
    await initializeAuthRedirect(auth);
    expect(auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("one-time-code", { flowId: "flow-1" });
    expect(window.location.search).toBe("?lang=zh");
    expect(window.location.hash).toBe("#/Profile");
    expect(consumeAuthRedirectError()).toBeNull();
  });

  it.each(["flow_state_expired", "pkce_code_verifier_not_found", "bad_code_verifier"])("makes %s recoverable and removes the spent code", async (code) => {
    window.history.replaceState(null, "", "/?code=expired&sb_flow_id=old");
    auth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: { code } });
    await initializeAuthRedirect(auth);
    expect(consumeAuthRedirectError()).toEqual({ code: "oauth_callback_failed" });
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#/Dashboard");
    expect(consumeAuthRedirectError()).toBeNull();
  });

  it.each([
    "/#error=access_denied&error_description=private-detail",
    "/?error=access_denied&error_description=private-detail&code=unused",
  ])("cleans provider rejection before routing: %s", async (url) => {
    window.history.replaceState(null, "", url);
    await initializeAuthRedirect(auth);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(consumeAuthRedirectError()).toEqual({ code: "access_denied" });
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#/Dashboard");
  });

  it("times out a stalled exchange and lets the user start again", async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/?code=stalled");
    auth.exchangeCodeForSession.mockReturnValue(new Promise(() => {}));
    const pending = initializeAuthRedirect(auth);
    await vi.advanceTimersByTimeAsync(20000);
    await pending;
    expect(consumeAuthRedirectError()).toEqual({ code: "oauth_callback_failed" });
    expect(window.location.search).toBe("");
  });

  it("removes unsupported token fragments instead of routing to a 404", async () => {
    window.history.replaceState(null, "", "/#access_token=test-token&refresh_token=test-refresh");
    await initializeAuthRedirect(auth);
    expect(window.location.hash).toBe("#/Dashboard");
    expect(consumeAuthRedirectError()).toEqual({ code: "oauth_callback_invalid" });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it.each(["code=&sb_flow_id=old", "sb_flow_id=orphan", "code="])("clears incomplete callback parameters %s", async (query) => {
    window.history.replaceState(null, "", "/?lang=zh&" + query + "#/Settings");
    await initializeAuthRedirect(auth);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(consumeAuthRedirectError()).toEqual({ code: "oauth_callback_invalid" });
    expect(window.location.search).toBe("?lang=zh");
    expect(window.location.hash).toBe("#/Settings");
  });

  it("only opens a reset screen for a recovery flow confirmed by the SDK", async () => {
    window.history.replaceState(null, "", "/?recover=1&code=a&sb_flow_id=session");
    const session = { user: { id: "learner-a" } };
    auth.exchangeCodeForSession.mockResolvedValueOnce({ data: { session, redirectType: "recovery" }, error: null });
    await initializeAuthRedirect(auth);
    expect(window.location.search).toBe("");
    expect(recoveryUser()).toBe(session.user.id);
    window.history.replaceState(null, "", "/?recover=1&code=b");
    auth.exchangeCodeForSession.mockResolvedValueOnce({ data: { session, redirectType: null }, error: null });
    await initializeAuthRedirect(auth);
    expect(recoveryUser()).toBeNull();
  });

  it.each(["?recover=1", "?recover=1&error=access_denied&error_code=otp_expired"])("invalid recovery links do not create a session %s", async (query) => {
    window.history.replaceState(null, "", "/" + query);
    await initializeAuthRedirect(auth);
    expect(consumeAuthRedirectError()).toEqual({ code: "recovery_invalid" });
    expect(recoveryUser()).toBeNull();
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("leaves normal navigation alone", async () => {
    window.history.replaceState(null, "", "/?lang=zh#/Messages?thread=42");
    await initializeAuthRedirect(auth);
    expect(window.location.hash).toBe("#/Messages?thread=42");
    expect(window.location.search).toBe("?lang=zh");
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
