import { withAuthTimeout } from "./auth-errors";

/**
 * @param {typeof fetch} fetchImpl
 * @returns {typeof fetch}
 */
export function createAuthFetch(fetchImpl = globalThis.fetch.bind(globalThis), timeoutMs = 15000) {
  return async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!new URL(url).pathname.startsWith("/auth/v1/")) return fetchImpl(input, init);

    const controller = new AbortController();
    const callerSignal = init.signal ?? (input instanceof Request ? input.signal : null);
    const abortFromCaller = () => controller.abort(callerSignal.reason);
    const aborted = new Promise((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
    });
    if (callerSignal?.aborted) abortFromCaller();
    else callerSignal?.addEventListener("abort", abortFromCaller, { once: true });

    const request = async () => {
      controller.signal.throwIfAborted();
      const response = await fetchImpl(input, { ...init, signal: controller.signal });
      // Auth responses are small JSON bodies. Include body transfer in the deadline
      // so a stalled response cannot later establish an obsolete session in the SDK.
      const body = await response.text();
      return new Response(body || null, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    };

    try {
      return await withAuthTimeout(Promise.race([request(), aborted]), timeoutMs);
    } catch (error) {
      controller.abort(error);
      throw error;
    } finally {
      callerSignal?.removeEventListener("abort", abortFromCaller);
    }
  };
}
