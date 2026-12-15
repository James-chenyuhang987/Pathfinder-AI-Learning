import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { consumeAuthRedirectError, initializeAuthRedirect } from "../src/lib/auth-redirect";
import { withAuthTimeout } from "../src/lib/auth-errors";
import { createAuthFetch } from "../src/lib/auth-fetch";

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  consumeAuthRedirectError();
});
afterEach(() => vi.useRealTimers());

function createTestClient(storageKey, storage, fetch) {
  return createClient("https://auth.example.test", "public-test-key", {
    auth: { flowType: "pkce", experimental: { appendPkceFlowIdToRedirects: true }, detectSessionInUrl: false, persistSession: true, autoRefreshToken: false, storageKey, storage },
    global: { fetch: createAuthFetch(fetch) },
  });
}

it("completes a real SDK PKCE exchange and restores its persisted session", async () => {
  const storage = new Map();
  const adapter = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const user = { id: "test-user", email: "test@example.test", aud: "authenticated", app_metadata: {}, user_metadata: {} };
  const fetch = vi.fn(async () => new Response(JSON.stringify({
    access_token: "test-access-token", refresh_token: "test-refresh-token", expires_in: 3600, token_type: "bearer", user,
  }), { status: 200, headers: { "Content-Type": "application/json" } }));
  const client = createTestClient("pkce-test-session", adapter, fetch);
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: window.location.origin, skipBrowserRedirect: true },
  });
  expect(error).toBeNull();
  expect(new URL(data.url).searchParams.has("code_challenge")).toBe(true);
  const redirect = new URL(new URL(data.url).searchParams.get("redirect_to"));
  expect(redirect.searchParams.get("sb_flow_id")).toBeTruthy();
  redirect.searchParams.set("code", "test-authorization-code");
  window.history.replaceState(null, "", redirect.href);
  await initializeAuthRedirect(client.auth);
  expect(consumeAuthRedirectError()).toBeNull();
  expect(fetch).toHaveBeenCalledOnce();
  const [url, request] = fetch.mock.calls[0];
  expect(String(url)).toContain("/auth/v1/token?grant_type=pkce");
  expect(JSON.parse(request.body)).toMatchObject({ auth_code: "test-authorization-code", code_verifier: expect.any(String) });
  const session = await client.auth.getSession();
  expect(session.data.session.user.id).toBe(user.id);
  expect(window.location.search).toBe("");

  // A fresh client sees the same saved session, as it would after a page reload.
  const restored = createTestClient("restored-test-session", {
    ...adapter,
    getItem: (key) => adapter.getItem(key.replace("restored-test-session", "pkce-test-session")),
  }, fetch);
  expect((await restored.auth.getSession()).data.session.user.id).toBe(user.id);
  expect(fetch).toHaveBeenCalledOnce();
});

it("reports a missing PKCE verifier with the real SDK without making a token request", async () => {
  const fetch = vi.fn();
  const client = createTestClient("missing-verifier-test", {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  }, fetch);
  window.history.replaceState(null, "", "/?code=code-from-another-browser");
  await initializeAuthRedirect(client.auth);
  expect(consumeAuthRedirectError()).toEqual({ code: "oauth_callback_failed" });
  expect(window.location.search).toBe("");
  expect(fetch).not.toHaveBeenCalled();
});

it("does not let a timed-out password response overwrite a newer login", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  let finishOldRequest;
  const oldResponse = new Promise((resolve) => { finishOldRequest = resolve; });
  const responseFor = (id) => new Response(JSON.stringify({
    access_token: `test-${id}`, refresh_token: `refresh-${id}`, expires_in: 3600,
    token_type: "bearer", user: { id, aud: "authenticated" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  const storage = new Map();
  const fetch = vi.fn().mockReturnValueOnce(oldResponse).mockResolvedValueOnce(responseFor("new-account"));
  const client = createTestClient("timeout-session-test", {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  }, fetch);
  await client.auth.initialize();
  const signIn = async (email) => {
    const { data, error } = await client.auth.signInWithPassword({ email, password: "test-password" });
    if (error) throw error;
    return data;
  };
  const oldLogin = signIn("old@example.test");
  const timedOut = withAuthTimeout(oldLogin).catch((error) => error);
  await vi.advanceTimersByTimeAsync(20000);
  expect(await timedOut).toBeInstanceOf(Error);
  await signIn("new@example.test");
  finishOldRequest(responseFor("old-account"));
  await oldLogin.catch(() => {});
  expect((await client.auth.getSession()).data.session.user.id).toBe("new-account");
});

it("keeps GitHub verifiers distinct when a stale tab fails before the active tab finishes", async () => {
  const values = new Map();
  const store = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const fetch = vi.fn(async (_, init) => {
    const request = JSON.parse(init.body);
    const failed = request.auth_code === "old";
    return new Response(JSON.stringify(failed ? { code: "flow_state_expired", message: "Expired" } : {
      access_token: "new-token", refresh_token: "new-refresh", expires_in: 3600, token_type: "bearer",
      user: { id: "active", aud: "authenticated", app_metadata: {}, user_metadata: {} },
    }), { status: failed ? 400 : 200, headers: { "Content-Type": "application/json" } });
  });
  const client = createTestClient("parallel-pkce", store, fetch);
  async function begin(code) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "github", options: { redirectTo: window.location.origin, skipBrowserRedirect: true },
    });
    expect(error).toBeNull();
    const callback = new URL(new URL(data.url).searchParams.get("redirect_to"));
    callback.searchParams.set("code", code);
    return callback;
  }
  const oldFlow = await begin("old");
  const newFlow = await begin("new");
  expect(oldFlow.searchParams.get("sb_flow_id")).not.toBe(newFlow.searchParams.get("sb_flow_id"));
  window.history.replaceState(null, "", oldFlow.href);
  await initializeAuthRedirect(client.auth);
  expect(consumeAuthRedirectError()?.code).toBe("oauth_callback_failed");
  window.history.replaceState(null, "", newFlow.href);
  await initializeAuthRedirect(client.auth);
  expect(consumeAuthRedirectError()).toBeNull();
  expect((await client.auth.getSession()).data.session.user.id).toBe("active");
  expect(fetch).toHaveBeenCalledTimes(2);
  const verifiers = fetch.mock.calls.map(([, init]) => JSON.parse(init.body).code_verifier);
  expect(verifiers[0]).not.toBe(verifiers[1]);
});
