import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { AlertCircle, BookOpen, Loader2, GraduationCap, Users, Copy, CheckCircle, Eye, EyeOff, Github, Hash, LockKeyhole, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/AuthContext";
import { consumeAuthRedirectError } from "@/lib/auth-redirect";
import { useLanguage } from "@/lib/LanguageContext";

const MINIMUM_PASSWORD_LENGTH = 8;
const CONFIRMATION_RESEND_COOLDOWN_SECONDS = 60;

function isTooManyAttemptsError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return error?.status === 429
    || code.includes("rate_limit")
    || message.includes("rate limit")
    || message.includes("too many requests");
}

function isInvalidCredentialsError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return code === "invalid_credentials" || message.includes("invalid login credentials");
}

function isInvalidEmailError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return code === "email_address_invalid"
    || code === "validation_failed"
    || message.includes("invalid email");
}

function isWeakPasswordError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return code === "weak_password"
    || message.includes("password should")
    || message.includes("password must");
}

function isOAuthRedirectError(error) {
  const code = String(error?.code || "").toLowerCase();
  return code === "access_denied"
    || code.includes("oauth")
    || code.includes("provider");
}

function isSignupConfirmationRequired(error) {
  return String(error?.code || "").toLowerCase() === "signup_confirmation_required";
}

function generateClassCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export default function AuthGuard({ children }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState("checking"); // checking | authed | guest | role | teacher_setup | student_code
  const [saving, setSaving] = useState(false);
  const [className, setClassName] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [setupError, setSetupError] = useState("");
  const [copied, setCopied] = useState(false);
  const [generatedCode, setGeneratedCode] = useState(generateClassCode());
  const [authMode, setAuthMode] = useState("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signInError, setSignInError] = useState("");
  const [confirmationNotice, setConfirmationNotice] = useState("");
  const [confirmationResendPending, setConfirmationResendPending] = useState(false);
  const [confirmationResendCooldown, setConfirmationResendCooldown] = useState(0);
  const [githubSignInPending, setGitHubSignInPending] = useState(false);
  const [redirectError, setRedirectError] = useState(() => consumeAuthRedirectError());
  const {
    user,
    isAuthenticated,
    isLoadingAuth,
    signInWithGitHub,
    signInWithPassword,
    signUpWithPassword,
    resendSignupConfirmation,
    refreshUser,
  } = useAuth();

  useEffect(() => {
    if (isLoadingAuth) {
      setStatus("checking");
    } else if (!isAuthenticated || !user) {
      setStatus("guest");
    } else if (!user.app_role && user.role !== "admin") {
      setStatus("role");
    } else {
      setStatus("authed");
    }
  }, [isAuthenticated, isLoadingAuth, user]);

  const handleSelectRole = async (role) => {
    if (role === "teacher") {
      setStatus("teacher_setup");
    } else {
      setStatus("student_code");
    }
  };

  const handleTeacherSetup = async () => {
    if (!className.trim()) return;
    setSaving(true);
    setSetupError("");
    try {
      const classroom = await base44.operations.createClassroom(
        className.trim(),
        generatedCode,
      );
      setGeneratedCode(classroom.class_code);
      const refreshedUser = await refreshUser();
      if (!refreshedUser) throw new Error("Account refresh failed after creating the class.");
      setStatus("authed");
    } catch (error) {
      console.error("Failed to create teacher account:", error);
      setSetupError(error.message || t("auth.createClassFailed"));
    } finally {
      setSaving(false);
    }
  };

  const handleStudentJoin = async (skip = false) => {
    setSaving(true);
    setCodeError("");

    try {
      const code = !skip && codeInput.trim() ? codeInput.trim().toUpperCase() : null;
      await base44.operations.joinClassroom(code);
      const refreshedUser = await refreshUser();
      if (!refreshedUser) throw new Error("Account refresh failed after joining the class.");
      setStatus("authed");
    } catch (error) {
      console.error("Failed to finish student setup:", error);
      setCodeError(error.message || t("auth.joinFailed"));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (confirmationResendCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setConfirmationResendCooldown((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [confirmationResendCooldown]);

  const handleResendConfirmation = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || confirmationResendPending || confirmationResendCooldown > 0) {
      return;
    }
    setConfirmationResendPending(true);
    setSignInError("");
    try {
      await resendSignupConfirmation(normalizedEmail);
      setEmail(normalizedEmail);
      setConfirmationResendCooldown(CONFIRMATION_RESEND_COOLDOWN_SECONDS);
      setConfirmationNotice(t("auth.confirmationResent"));
    } catch (error) {
      console.error("Failed to resend signup confirmation:", error);
      setSignInError(
        isTooManyAttemptsError(error)
          ? t("auth.tooManyAttempts")
          : t("auth.confirmationResendFailed"),
      );
    } finally {
      setConfirmationResendPending(false);
    }
  };

  const handlePasswordAuth = async (event) => {
    event?.preventDefault();
    if (!email.trim() || !password || saving || githubSignInPending) return;

    setSignInError("");
    setConfirmationNotice("");
    setRedirectError(null);

    if (password.length < MINIMUM_PASSWORD_LENGTH) {
      setSignInError(t("auth.passwordTooShort", { count: MINIMUM_PASSWORD_LENGTH }));
      return;
    }
    if (authMode === "signUp" && password !== passwordConfirmation) {
      setSignInError(t("auth.passwordsDoNotMatch"));
      return;
    }

    setSaving(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (authMode === "signUp") {
        await signUpWithPassword(normalizedEmail, password);
      } else {
        await signInWithPassword(normalizedEmail, password);
      }
      setEmail(normalizedEmail);
    } catch (error) {
      console.error(`Failed to ${authMode === "signUp" ? "register" : "sign in"} with password:`, error);
      if (isSignupConfirmationRequired(error)) {
        setConfirmationNotice(t("auth.confirmationRequired"));
        setSignInError("");
      } else if (isTooManyAttemptsError(error)) {
        setSignInError(t("auth.tooManyAttempts"));
      } else if (authMode === "signUp" && isInvalidEmailError(error)) {
        setSignInError(t("auth.invalidEmail"));
      } else if (authMode === "signUp" && isWeakPasswordError(error)) {
        setSignInError(t("auth.passwordTooShort", { count: MINIMUM_PASSWORD_LENGTH }));
      } else if (authMode === "signIn" && isInvalidCredentialsError(error)) {
        setSignInError(t("auth.invalidCredentials"));
      } else {
        setSignInError(t(authMode === "signUp" ? "auth.registrationFailed" : "auth.signInFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleGitHubSignIn = async () => {
    if (saving || githubSignInPending) return;

    setGitHubSignInPending(true);
    setSignInError("");
    setRedirectError(null);
    try {
      await signInWithGitHub();
    } catch (error) {
      console.error("Failed to start GitHub sign-in:", error);
      setSignInError(t("auth.githubSignInFailed"));
      setGitHubSignInPending(false);
    }
  };

  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (status === "checking") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-slate-400" />
      </div>
    );
  }

  if (status === "guest") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 sm:p-10 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-md">
            <BookOpen className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 mb-1">Pathfinder</h1>
          <p className="text-slate-500 text-sm mb-3">{t("auth.tagline")}</p>
          <div className="flex flex-col gap-2 mb-6 text-left text-xs bg-slate-50 rounded-xl p-4 border border-slate-100">
            <p className="font-semibold text-slate-600 mb-1">{t("auth.twoWays")}</p>
            <div className="flex items-start gap-2">
              <GraduationCap className="w-4 h-4 text-violet-500 mt-0.5 flex-shrink-0" />
              <p className="text-slate-500"><strong className="text-slate-700">{t("auth.student")}</strong> — {t("auth.studentDescription")}</p>
            </div>
            <div className="flex items-start gap-2 mt-1">
              <Users className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
              <p className="text-slate-500"><strong className="text-slate-700">{t("auth.teacher")}</strong> — {t("auth.teacherDescription")}</p>
            </div>
          </div>
          {confirmationNotice && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-left text-xs text-emerald-700">
              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>{confirmationNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleResendConfirmation()}
                disabled={!email.trim() || confirmationResendPending || confirmationResendCooldown > 0 || saving || githubSignInPending}
                className="mt-2 inline-flex items-center text-xs font-semibold text-emerald-800 underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {confirmationResendPending
                  ? t("auth.resendingConfirmation")
                  : confirmationResendCooldown > 0
                    ? t("auth.resendConfirmationIn", { count: confirmationResendCooldown })
                    : t("auth.resendConfirmation")}
              </button>
            </div>
          )}
          {(signInError || redirectError) && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-left text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                {signInError || t(
                  isOAuthRedirectError(redirectError)
                    ? "auth.githubSignInFailed"
                    : "auth.signInFailed",
                )}
              </span>
            </div>
          )}
          <Button
            type="button"
            onClick={() => void handleGitHubSignIn()}
            disabled={saving || githubSignInPending}
            variant="outline"
            className="mb-4 h-11 w-full border-slate-300 bg-white font-semibold text-slate-800 hover:bg-slate-50"
          >
            {githubSignInPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t("auth.signingInWithGitHub")}</>
              : <><Github className="mr-2 h-4 w-4" />{t("auth.continueWithGitHub")}</>}
          </Button>
          <div className="mb-4 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            <span>{t("auth.orUseEmail")}</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>
          <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label={t("auth.emailAccount")}>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === "signIn"}
              onClick={() => {
                setAuthMode("signIn");
                setPassword("");
                setPasswordConfirmation("");
                setSignInError("");
                setConfirmationNotice("");
                setRedirectError(null);
              }}
              disabled={saving || confirmationResendPending || githubSignInPending}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                authMode === "signIn"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {t("auth.signIn")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === "signUp"}
              onClick={() => {
                setAuthMode("signUp");
                setPassword("");
                setPasswordConfirmation("");
                setSignInError("");
                setConfirmationNotice("");
                setRedirectError(null);
              }}
              disabled={saving || confirmationResendPending || githubSignInPending}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                authMode === "signUp"
                  ? "bg-white text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {t("auth.signUp")}
            </button>
          </div>
          <form className="space-y-3 text-left" onSubmit={handlePasswordAuth}>
            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-semibold text-slate-600">
                {t("auth.email")}
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setSignInError("");
                  }}
                  placeholder={t("auth.emailPlaceholder")}
                  className="flex h-11 w-full rounded-md border border-slate-200 bg-white px-3 py-2 pl-10 text-sm ring-offset-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  autoComplete="email"
                  disabled={saving || githubSignInPending}
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-semibold text-slate-600">
                {t("auth.password")}
              </label>
              <div className="relative">
                <LockKeyhole className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setSignInError("");
                  }}
                  placeholder={t("auth.passwordPlaceholder")}
                  className="flex h-11 w-full rounded-md border border-slate-200 bg-white px-10 py-2 text-sm ring-offset-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  autoComplete={authMode === "signUp" ? "new-password" : "current-password"}
                  minLength={MINIMUM_PASSWORD_LENGTH}
                  disabled={saving || githubSignInPending}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  disabled={saving || githubSignInPending}
                  className="absolute right-3 top-3 text-slate-400 transition hover:text-slate-600"
                  aria-label={t(showPassword ? "auth.hidePassword" : "auth.showPassword")}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            {authMode === "signUp" && (
              <div>
                <label htmlFor="auth-password-confirmation" className="mb-1.5 block text-sm font-semibold text-slate-600">
                  {t("auth.confirmPassword")}
                </label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-password-confirmation"
                    type={showPassword ? "text" : "password"}
                    value={passwordConfirmation}
                    onChange={(event) => {
                      setPasswordConfirmation(event.target.value);
                      setSignInError("");
                    }}
                    placeholder={t("auth.confirmPasswordPlaceholder")}
                    className="flex h-11 w-full rounded-md border border-slate-200 bg-white px-3 py-2 pl-10 text-sm ring-offset-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    autoComplete="new-password"
                    minLength={MINIMUM_PASSWORD_LENGTH}
                    disabled={saving || githubSignInPending}
                    required
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  {t("auth.passwordRequirement", { count: MINIMUM_PASSWORD_LENGTH })}
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={!email.trim() || !password || (authMode === "signUp" && !passwordConfirmation) || saving || githubSignInPending}
              className="inline-flex h-11 w-full items-center justify-center rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white ring-offset-white transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
            >
              {saving
                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t(authMode === "signUp" ? "auth.creatingAccount" : "auth.signingIn")}</>
                : t(authMode === "signUp" ? "auth.createAccount" : "auth.signIn")}
            </button>
            <p className="text-center text-xs leading-relaxed text-slate-400">
              {t("auth.passwordRecoveryUnavailable")}
            </p>
          </form>
        </div>
      </div>
    );
  }

  if (status === "role") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full">
          <div className="text-center mb-8">
            <div className="w-12 h-12 bg-gradient-to-br from-amber-400 to-orange-500 rounded-xl flex items-center justify-center mx-auto mb-4 shadow-md">
              <BookOpen className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">{t("auth.welcome", { name: user?.full_name || user?.email })}</h2>
            <p className="text-slate-500 text-sm mt-1">{t("auth.chooseRole")}</p>
          </div>
          <div className="space-y-3">
            <button onClick={() => handleSelectRole("student")} disabled={saving}
              className="w-full text-left p-4 border-2 border-slate-100 hover:border-violet-300 hover:bg-violet-50 rounded-xl transition-all group">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-violet-100 group-hover:bg-violet-200 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors">
                  <GraduationCap className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-bold text-slate-800">{t("auth.studentChoice")}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{t("auth.studentDescription")}</p>
                </div>
              </div>
            </button>
            <button onClick={() => handleSelectRole("teacher")} disabled={saving}
              className="w-full text-left p-4 border-2 border-slate-100 hover:border-blue-300 hover:bg-blue-50 rounded-xl transition-all group">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 group-hover:bg-blue-200 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors">
                  <Users className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="font-bold text-slate-800">{t("auth.teacherChoice")}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{t("auth.teacherDescription")}</p>
                </div>
              </div>
            </button>
          </div>
          {saving && (
            <div className="mt-4 flex items-center justify-center gap-2 text-slate-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> {t("auth.settingUp")}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (status === "teacher_setup") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">{t("auth.createClass")}</h2>
            <p className="text-slate-500 text-sm mt-1">{t("auth.createClassDescription")}</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">{t("auth.className")}</label>
              <Input
                value={className}
                onChange={e => setClassName(e.target.value)}
                placeholder={t("auth.classNamePlaceholder")}
                className="h-11"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">{t("auth.classCode")}</label>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <Hash className="w-5 h-5 text-blue-500 flex-shrink-0" />
                <span className="font-mono text-2xl font-bold text-slate-800 tracking-widest flex-1">{generatedCode}</span>
                <button onClick={copyCode} className="text-slate-400 hover:text-slate-700 transition-colors">
                  {copied ? <CheckCircle className="w-5 h-5 text-emerald-500" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">{t("auth.shareCode")}</p>
            </div>
            {setupError && <p className="text-xs text-red-500">{setupError}</p>}

            <Button
              onClick={handleTeacherSetup}
              disabled={!className.trim() || saving}
              className="w-full bg-blue-600 hover:bg-blue-700 h-11 font-semibold"
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />{t("auth.creatingClass")}</> : t("auth.createClassContinue")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (status === "student_code") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 max-w-sm w-full">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-violet-100 rounded-xl flex items-center justify-center mx-auto mb-3">
              <GraduationCap className="w-6 h-6 text-violet-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-800">{t("auth.joinClass")}</h2>
            <p className="text-slate-500 text-sm mt-1">{t("auth.joinClassDescription")}</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">{t("auth.classCodeOptional")}</label>
              <Input
                value={codeInput}
                onChange={e => { setCodeInput(e.target.value.toUpperCase()); setCodeError(""); }}
                placeholder={t("auth.codePlaceholder")}
                className="h-11 font-mono text-center text-xl tracking-widest uppercase"
                maxLength={6}
              />
              {codeError && <p className="text-xs text-red-500 mt-1.5">{codeError}</p>}
              <p className="text-xs text-slate-400 mt-1.5">{t("auth.codeOptionalHint")}</p>
            </div>

            <Button
              onClick={() => handleStudentJoin(false)}
              disabled={saving || !codeInput.trim()}
              className="w-full bg-violet-600 hover:bg-violet-700 h-11 font-semibold"
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />{t("auth.joining")}</> : t("auth.joinContinue")}
            </Button>

            <button
              onClick={() => handleStudentJoin(true)}
              disabled={saving}
              className="w-full text-sm text-slate-400 hover:text-slate-600 transition-colors py-1"
            >
              {t("auth.skipClass")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}