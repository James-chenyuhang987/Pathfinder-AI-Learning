// @vitest-environment node
import { expect, it } from "vitest";
import { loopbackUrl } from "../scripts/local-stack.mjs";

it.each(["https://example.org", "http://127.0.0.1.example.org", "http://user@localhost", "file:///tmp/example", "http://localhost?data=x"])("rejects nonlocal or ambiguous test endpoints %s", (input) => {
  expect(() => loopbackUrl(input)).toThrow();
});
it.each(["http://127.0.0.1:54321", "http://[::1]:11434/v1", "http://localhost:5173"])("accepts loopback services %s", (input) => {
  expect(loopbackUrl(input).href).toBe(new URL(input).href);
});
