import { afterEach, expect, it, vi } from "vitest";
import { createAuthFetch } from "../src/lib/auth-fetch";

const authUrl = "https://auth.example.test/auth/v1/token?grant_type=password";
afterEach(() => vi.useRealTimers());

it("aborts an authentication response whose body stalls after the headers arrive", async () => {
  vi.useFakeTimers();
  const response = new Response("unused");
  vi.spyOn(response, "text").mockReturnValue(new Promise(() => {}));
  const fetch = vi.fn().mockResolvedValue(response);
  const result = createAuthFetch(fetch, 100)(authUrl).catch((error) => error);
  await vi.advanceTimersByTimeAsync(100);
  expect((await result).code).toBe("auth_timeout");
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
});

it("preserves server error status, headers, and JSON used by the SDK", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "invalid_credentials" }), {
    status: 400,
    headers: { "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01" },
  }));
  const response = await createAuthFetch(fetch)(authUrl);
  expect(response.status).toBe(400);
  expect(response.headers.get("X-Supabase-Api-Version")).toBe("2024-01-01");
  expect(await response.json()).toEqual({ code: "invalid_credentials" });
});

it("preserves a successful sign-out response with no body", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  const response = await createAuthFetch(fetch)("https://auth.example.test/auth/v1/logout");
  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
});

it("does not start a request that the caller already cancelled", async () => {
  const controller = new AbortController();
  controller.abort();
  const fetch = vi.fn();
  await expect(createAuthFetch(fetch)(authUrl, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).not.toHaveBeenCalled();
});

it("honors caller cancellation even when the transport does not settle", async () => {
  const controller = new AbortController();
  const fetch = vi.fn().mockReturnValue(new Promise(() => {}));
  const request = createAuthFetch(fetch)(authUrl, { signal: controller.signal });
  const failed = expect(request).rejects.toMatchObject({ name: "AbortError" });
  controller.abort();
  await failed;
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
});

it("does not time out or buffer AI and database requests", async () => {
  vi.useFakeTimers();
  let finish;
  const fetch = vi.fn().mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const init = { method: "POST" };
  const response = new Response("streamed response");
  const request = createAuthFetch(fetch, 100)("https://auth.example.test/functions/v1/ai", init);
  await vi.advanceTimersByTimeAsync(1000);
  finish(response);
  expect(await request).toBe(response);
  expect(fetch).toHaveBeenCalledWith("https://auth.example.test/functions/v1/ai", init);
  expect(response.bodyUsed).toBe(false);
});
