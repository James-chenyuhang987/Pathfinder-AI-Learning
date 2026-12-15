import React from "react";
import { JSDOM } from "jsdom";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

// Use the application, router, auth context, adapter, and SDK together. Only the
// HTTP boundary is simulated; no production account or service is contacted.
let App;
let supabase;
let queryClient;
let storageWindow;
let profileFails = false;
let sessionRevoked = false;
const unexpectedRequests = [];
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "learner@example.test", aud: "authenticated", role: "authenticated",
  app_metadata: { provider: "email" }, user_metadata: {},
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01" },
});
const fetch = vi.fn(async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.pathname === "/auth/v1/token") {
    const credentials = JSON.parse(init.body);
    if (credentials.password === "wrong") return json({ code: "invalid_credentials", message: "Invalid login credentials" }, 400);
    return json({ access_token: "app-test-access", refresh_token: "app-test-refresh", expires_in: 3600, token_type: "bearer", user });
  }
  if (url.pathname === "/auth/v1/user") {
    return sessionRevoked ? json({ code: "session_not_found", message: "Session missing" }, 401) : json(user);
  }
  if (url.pathname === "/rest/v1/profiles") {
    return profileFails
      ? json({ code: "42501", message: "Private database diagnostic" }, 403)
      : json({ id: user.id, email: user.email, full_name: "Learner", app_role: null, role: "user" });
  }
  if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
  unexpectedRequests.push(url.pathname);
  throw new Error(`Unexpected test request: ${url.pathname}`);
});

beforeAll(async () => {
  // Node 26 exposes its own unconfigured localStorage getter. Use DOM storage
  // explicitly so this exercises browser persistence instead of the SDK fallback.
  storageWindow = new JSDOM("", { url: "https://app.example.test" }).window;
  vi.stubGlobal("localStorage", storageWindow.localStorage);
  vi.stubEnv("VITE_SUPABASE_URL", "https://app-auth.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "public-test-key");
  vi.stubEnv("VITE_GITHUB_LOGIN", "false");
  vi.stubEnv("VITE_PASSWORD_RECOVERY", "true");
  vi.stubGlobal("fetch", fetch);
  ({ default: App } = await import("../src/App"));
  ({ supabase } = await import("../src/api/supabaseClient"));
  ({ queryClientInstance: queryClient } = await import("../src/lib/query-client"));
}, 15000);
beforeEach(() => {
  window.history.replaceState(null, "", "/");
  profileFails = false;
  sessionRevoked = false;
  unexpectedRequests.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  cleanup();
  queryClient.clear();
  await supabase.auth.signOut({ scope: "local" });
  expect(unexpectedRequests).toEqual([]);
});
afterAll(async () => {
  await supabase.auth.stopAutoRefresh();
  storageWindow.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function logIn(password = "correct-password") {
  const email = await screen.findByLabelText("Email");
  fireEvent.change(email, { target: { value: "Learner@Example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign In", exact: true }));
}

it("supports email-only login and clears the password when going to recovery and back", async () => {
  render(<App />);
  const email = await screen.findByLabelText("Email");
  expect(screen.queryByRole("button", { name: "Continue with GitHub" })).toBeNull();
  fireEvent.change(email, { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "discard-me" } });
  fireEvent.click(screen.getByRole("button", { name: "Forgot your password?" }));
  expect(screen.getByRole("heading", { name: "Reset your password" })).toBeTruthy();
  expect(screen.getByLabelText("Email").value).toBe(user.email);
  fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
  expect(screen.getByLabelText("Email").value).toBe(user.email);
  expect(screen.getByLabelText("Password").value).toBe("");
});

it("recovers from wrong credentials and a profile failure through the actual login UI", async () => {
  render(<App />);
  await logIn("wrong");
  expect(await screen.findByText("The email or password is incorrect.")).toBeTruthy();
  profileFails = true;
  await logIn();
  expect(await screen.findByText("Unable to load your account")).toBeTruthy();
  expect(screen.queryByText("Application configuration required")).toBeNull();
  expect(screen.queryByText("Private database diagnostic")).toBeNull();
  profileFails = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("How will you use Pathfinder?")).toBeTruthy();
  expect((await supabase.auth.getSession()).data.session.user.id).toBe(user.id);
  const sessionKey = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    .find((key) => key.endsWith("-auth-token"));
  expect(JSON.parse(localStorage.getItem(sessionKey)).user.id).toBe(user.id);
});

it("restores a session after remount and returns to login when that session is revoked", async () => {
  const view = render(<App />);
  await logIn();
  expect(await screen.findByText("How will you use Pathfinder?")).toBeTruthy();
  view.unmount();
  render(<App />);
  expect(await screen.findByText("How will you use Pathfinder?")).toBeTruthy();
  expect(screen.queryByLabelText("Password")).toBeNull();

  sessionRevoked = true;
  await act(() => supabase.auth.getUser());
  await waitFor(() => expect(screen.getByLabelText("Password")).toBeTruthy());
  expect(screen.queryByText("Application configuration required")).toBeNull();
  expect((await supabase.auth.getSession()).data.session).toBeNull();
});
