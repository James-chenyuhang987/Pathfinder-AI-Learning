import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import AuthGuard from "../src/components/AuthGuard";

// AuthGuard reads the build flags during import. Exercise the provider-enabled
// version even when a deployment intentionally hides its GitHub button.
vi.hoisted(() => {
  vi.stubEnv("VITE_GITHUB_LOGIN", "true");
  vi.stubEnv("VITE_PASSWORD_RECOVERY", "false");
});
afterAll(() => vi.unstubAllEnvs());

const auth = vi.hoisted(() => ({
  user: null, isAuthenticated: false, isLoadingAuth: false,
  signInWithPassword: vi.fn(), signUpWithPassword: vi.fn(), signInWithGitHub: vi.fn(),
  resendSignupConfirmation: vi.fn(),
}));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/api/base44Client", () => ({ base44: {} }));
vi.mock("@/lib/LanguageContext", () => ({ useLanguage: () => ({ t: (key) => key }) }));
beforeEach(() => {
  vi.clearAllMocks();
  auth.user = null;
  auth.isAuthenticated = false;
});
afterEach(cleanup);

it("allows existing passwords shorter than the new registration minimum", async () => {
  render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.change(screen.getByLabelText("auth.email"), { target: { value: "Old@Example.test" } });
  const password = screen.getByLabelText("auth.password");
  expect(password.hasAttribute("minlength")).toBe(false);
  fireEvent.change(password, { target: { value: "old123" } });
  fireEvent.submit(password.closest("form"));
  await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalledWith("old@example.test", "old123"));
});

it("still enforces the password minimum for new registrations", async () => {
  render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.click(screen.getByRole("tab", { name: "auth.signUp" }));
  fireEvent.change(screen.getByLabelText("auth.email"), { target: { value: "new@example.test" } });
  const password = screen.getByLabelText("auth.password");
  expect(password.getAttribute("minlength")).toBe("8");
  fireEvent.change(password, { target: { value: "short" } });
  fireEvent.change(screen.getByLabelText("auth.confirmPassword"), { target: { value: "short" } });
  fireEvent.submit(password.closest("form"));
  expect(screen.getByRole("alert").textContent).toBe("auth.passwordTooShort");
  expect(auth.signUpWithPassword).not.toHaveBeenCalled();
});

it("offers to resend confirmation after signup and clears it when the email changes", async () => {
  auth.signUpWithPassword.mockResolvedValueOnce({ confirmationRequired: true });
  auth.resendSignupConfirmation.mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce({});
  render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.click(screen.getByRole("tab", { name: "auth.signUp" }));
  const email = screen.getByLabelText("auth.email");
  const password = screen.getByLabelText("auth.password");
  fireEvent.change(email, { target: { value: "New@Example.test" } });
  fireEvent.change(password, { target: { value: "strongpassword" } });
  fireEvent.change(screen.getByLabelText("auth.confirmPassword"), { target: { value: "strongpassword" } });
  fireEvent.submit(password.closest("form"));
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "auth.confirmationRequested");
  expect(screen.getByRole("tab", { name: "auth.signIn" }).getAttribute("aria-selected")).toBe("true");
  expect(password.value).toBe("");
  const resend = screen.getByRole("button", { name: "auth.resendConfirmation" });
  fireEvent.click(resend);
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "auth.tooManyAttempts");
  fireEvent.click(resend);
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "auth.confirmationRequested");
  expect(auth.resendSignupConfirmation).toHaveBeenLastCalledWith("new@example.test");
  fireEvent.change(email, { target: { value: "different@example.test" } });
  expect(screen.queryByRole("button", { name: "auth.resendConfirmation" })).toBeNull();
});

it("offers to resend when sign-in reports an unconfirmed email", async () => {
  auth.signInWithPassword.mockRejectedValueOnce({ code: "email_not_confirmed" });
  render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.change(screen.getByLabelText("auth.email"), { target: { value: "pending@example.test" } });
  const password = screen.getByLabelText("auth.password");
  fireEvent.change(password, { target: { value: "strongpassword" } });
  fireEvent.submit(password.closest("form"));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "auth.confirmEmail");
  expect(screen.getByRole("button", { name: "auth.resendConfirmation" })).toBeTruthy();
});

it("shows a generic credential error and allows another attempt", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.signInWithPassword.mockRejectedValueOnce({ code: "invalid_credentials" }).mockResolvedValueOnce({});
  render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.change(screen.getByLabelText("auth.email"), { target: { value: "user@example.test" } });
  const password = screen.getByLabelText("auth.password");
  fireEvent.change(password, { target: { value: "incorrect" } });
  fireEvent.submit(password.closest("form"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("auth.invalidCredentials"));
  fireEvent.change(password, { target: { value: "correct123" } });
  fireEvent.submit(password.closest("form"));
  await waitFor(() => expect(auth.signInWithPassword).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("offers offline help when recovery mail is not configured", () => {
  render(<AuthGuard><div>protected</div></AuthGuard>);
  expect(screen.queryByRole("button", { name: "auth.forgot" })).toBeNull();
  fireEvent.click(screen.getByText("auth.help"));
  expect(screen.getByText("auth.passwordRecoveryUnavailable").closest("details").open).toBe(true);
});

it("restores login controls when returning from GitHub through browser history", async () => {
  render(<AuthGuard><div>protected</div></AuthGuard>);
  const github = screen.getByRole("button", { name: "auth.continueWithGitHub" });
  fireEvent.click(github);
  await waitFor(() => expect(auth.signInWithGitHub).toHaveBeenCalledOnce());
  expect(github.disabled).toBe(true);
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  expect(github.disabled).toBe(false);
});

it("keeps an unfinished role setup when the same profile is refreshed", () => {
  auth.user = { id: "new-user", app_role: null, role: "user" };
  auth.isAuthenticated = true;
  const view = render(<AuthGuard><div>protected</div></AuthGuard>);
  fireEvent.click(screen.getByText("auth.teacherChoice"));
  expect(screen.getByText("auth.createClass")).toBeTruthy();
  auth.user = { ...auth.user, full_name: "Updated name" };
  view.rerender(<AuthGuard><div>protected</div></AuthGuard>);
  expect(screen.getByText("auth.createClass")).toBeTruthy();
});

it("never renders protected children with a signed-out context", () => {
  auth.user = { id: "existing-user", app_role: "student" };
  auth.isAuthenticated = true;
  const renderChild = vi.fn();
  function Protected() { renderChild(auth.user); return <div>protected</div>; }
  const view = render(<AuthGuard><Protected /></AuthGuard>);
  renderChild.mockClear();
  auth.user = null;
  auth.isAuthenticated = false;
  view.rerender(<AuthGuard><Protected /></AuthGuard>);
  expect(renderChild).not.toHaveBeenCalled();
  expect(screen.queryByText("protected")).toBeNull();
});
