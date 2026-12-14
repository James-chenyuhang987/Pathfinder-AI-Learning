import React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/lib/AuthContext";

const mocks = vi.hoisted(() => ({
  me: vi.fn(), signOut: vi.fn(), logout: vi.fn(), signIn: vi.fn(), signUp: vi.fn(),
  listener: null, unsubscribe: vi.fn(), clear: vi.fn(),
}));
vi.mock("@/api/base44Client", () => ({ base44: { auth: {
  me: mocks.me, logout: mocks.logout,
  signInWithPassword: mocks.signIn, signUpWithPassword: mocks.signUp,
} } }));
vi.mock("@/api/supabaseClient", () => ({
  supabaseConfigurationError: null,
  authRedirectReady: Promise.resolve(),
  supabase: { auth: {
    signOut: mocks.signOut,
    onAuthStateChange: (listener) => {
      mocks.listener = listener;
      return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
    },
  } },
}));
vi.mock("@/lib/query-client", () => ({ queryClientInstance: { clear: mocks.clear } }));

let state;
function Probe() {
  state = useAuth();
  return <div>{state.user?.id || "guest"}</div>;
}
function mount() { return render(<AuthProvider><Probe /></AuthProvider>); }
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const userA = { id: "user-a", email: "a@example.test", app_role: "student" };
const userB = { id: "user-b", email: "b@example.test", app_role: "teacher" };
const missingSession = Object.assign(new Error("No session"), { name: "AuthSessionMissingError" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.me.mockReset().mockRejectedValue(missingSession);
  mocks.signOut.mockImplementation(async () => {
    mocks.listener("SIGNED_OUT", null);
    return { error: null };
  });
  mocks.logout.mockImplementation(() => mocks.signOut({ scope: "local" }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("authentication lifecycle", () => {
  it("shows a guest session without a configuration error", async () => {
    mount();
    await waitFor(() => expect(state.isLoadingAuth).toBe(false));
    expect(state.authError).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it("restores a saved account on page reload", async () => {
    mocks.me.mockResolvedValue(userA);
    mount();
    await waitFor(() => expect(state.user).toEqual(userA));
    expect(state.isLoadingAuth).toBe(false);
    expect(state.authError).toBeNull();
  });

  it.each(["refresh_token_not_found", "session_not_found", "bad_jwt"])("recovers %s to the login form", async (code) => {
    mocks.me.mockRejectedValue({ code });
    mount();
    await waitFor(() => expect(state.isLoadingAuth).toBe(false));
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(state.authError).toBeNull();
    expect(state.user).toBeNull();
  });

  it("allows retry after a temporary profile failure without deleting the session", async () => {
    mocks.me.mockRejectedValueOnce(new Error("Network unavailable"));
    mount();
    await waitFor(() => expect(state.authError?.type).toBe("authentication"));
    expect(mocks.signOut).not.toHaveBeenCalled();
    mocks.me.mockResolvedValue(userA);
    await act(() => state.checkAppState());
    expect(state.user).toEqual(userA);
    expect(state.authError).toBeNull();
  });

  it("clears a previous error on sign-out", async () => {
    mocks.me.mockRejectedValueOnce(new Error("Network unavailable"));
    mount();
    await waitFor(() => expect(state.authError).not.toBeNull());
    await act(() => state.logout());
    expect(state.authError).toBeNull();
    expect(state.user).toBeNull();
  });

  it("does not restore a stale profile after sign-out", async () => {
    const pending = deferred();
    mocks.me.mockReturnValueOnce(pending.promise);
    mount();
    await waitFor(() => expect(mocks.me).toHaveBeenCalledOnce());
    act(() => mocks.listener("SIGNED_OUT", null));
    await act(async () => pending.resolve(userA));
    expect(state.user).toBeNull();
    expect(state.isLoadingAuth).toBe(false);
  });

  it("does not let an old account response overwrite a new account", async () => {
    const pending = deferred();
    mocks.me.mockReturnValueOnce(pending.promise).mockResolvedValue(userB);
    mount();
    await waitFor(() => expect(mocks.me).toHaveBeenCalledOnce());
    act(() => mocks.listener("SIGNED_IN", { user: userB }));
    await waitFor(() => expect(state.user).toEqual(userB));
    await act(async () => pending.resolve(userA));
    expect(state.user).toEqual(userB);
  });

  it.each(["signInWithPassword", "signUpWithPassword"])("loads the profile after %s and coalesces the auth event", async (method) => {
    mount();
    await waitFor(() => expect(state.isLoadingAuth).toBe(false));
    const pending = deferred();
    mocks.me.mockReturnValue(pending.promise);
    const authenticate = async () => mocks.listener("SIGNED_IN", { user: userA });
    mocks.signIn.mockImplementation(authenticate);
    mocks.signUp.mockImplementation(authenticate);
    let completion;
    await act(async () => { completion = state[method]("a@example.test", "password"); });
    await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(2));
    await act(async () => { pending.resolve(userA); await completion; });
    expect(state.user).toEqual(userA);
    expect(state.authError).toBeNull();
  });

  it("does not refetch or replace the profile on token refresh or tab focus", async () => {
    mocks.me.mockResolvedValue(userA);
    mount();
    await waitFor(() => expect(state.user).toEqual(userA));
    vi.useFakeTimers();
    act(() => {
      mocks.listener("TOKEN_REFRESHED", { user: userA });
      mocks.listener("SIGNED_IN", { user: userA });
    });
    await act(() => vi.runOnlyPendingTimersAsync());
    expect(mocks.me).toHaveBeenCalledOnce();
    expect(state.user).toBe(userA);
  });

  it("ends a stalled profile check and ignores its late response after retry", async () => {
    vi.useFakeTimers();
    const pending = deferred();
    mocks.me.mockReturnValueOnce(pending.promise);
    mount();
    await act(() => vi.advanceTimersByTimeAsync(20000));
    expect(state.isLoadingAuth).toBe(false);
    expect(state.authError?.type).toBe("authentication");
    mocks.me.mockResolvedValue(userB);
    await act(() => state.checkAppState());
    await act(async () => pending.resolve(userA));
    expect(state.user).toEqual(userB);
  });

  it("cancels queued profile work when unmounted", async () => {
    const view = mount();
    await waitFor(() => expect(state.isLoadingAuth).toBe(false));
    vi.useFakeTimers();
    act(() => mocks.listener("SIGNED_IN", { user: userA }));
    view.unmount();
    await vi.runOnlyPendingTimersAsync();
    expect(mocks.me).toHaveBeenCalledOnce();
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
  });
});
