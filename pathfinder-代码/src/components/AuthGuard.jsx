import React, { useEffect, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Check, ChevronRight, Eye, EyeOff, Github, Globe2, GraduationCap, Loader2, LogOut, Users } from "lucide-react";
import { base44 } from "@/api/base44Client";
import Brand from "@/components/Brand";
import { useAuth } from "@/lib/AuthContext";
import { consumeAuthRedirectError } from "@/lib/auth-redirect";
import { useLanguage } from "@/lib/LanguageContext";

const MINIMUM_PASSWORD_LENGTH = 8;
const recoveryEnabled = import.meta.env.VITE_PASSWORD_RECOVERY === "true";
const githubEnabled = import.meta.env.VITE_GITHUB_LOGIN !== "false";
const field = "mt-2 h-12 w-full rounded-xl border border-[#cdd9d1] bg-white px-4 text-base font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-100 disabled:opacity-60 sm:text-sm";
const action = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#104c3d] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#08382d] disabled:cursor-not-allowed disabled:bg-[#51796e]";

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

function AuthShell({ children }) {
  const { language, setLanguage, t } = useLanguage();
  const chinese = language === "zh-CN";
  return (
    <main className="mx-auto grid min-h-dvh max-w-[1760px] bg-[#fdfefb] p-4 text-[#173d32] md:grid-cols-[46%_1fr] md:p-5">
      <aside className="relative hidden overflow-hidden rounded-[28px] bg-[#d9f1d7] md:block">
        <img className="absolute inset-0 h-full w-full object-cover object-[center_40%]" src={import.meta.env.BASE_URL + "trail.webp"} alt="" />
        <div className="relative p-[8%]">
          <Brand />
          <p className="mt-[min(5vh,4vw)] text-[clamp(2rem,3.9vw,4rem)] font-extrabold leading-[1.08] tracking-[-0.04em]">
            {t("auth.heroFirst")}<br />{t("auth.heroSecond")}
          </p>
        </div>
      </aside>
      <section className="flex min-w-0 flex-col px-1 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-2 py-2 md:justify-end">
          <span className="inline-flex md:hidden"><Brand /></span>
          <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-emerald-900/15 px-3.5 text-sm font-semibold hover:bg-emerald-50"
            lang={chinese ? "en" : "zh-CN"} onClick={() => setLanguage(chinese ? "en" : "zh-CN")}>
            <Globe2 size={16} aria-hidden />{chinese ? "English" : "简体中文"}
          </button>
        </header>
        <div className="relative mt-4 h-32 overflow-hidden rounded-2xl bg-[#d9f1d7] md:hidden">
          <img src={import.meta.env.BASE_URL + "trail.webp"} alt="" className="h-full w-full object-cover object-[center_58%]" />
        </div>
        <div className="mx-auto my-auto w-full max-w-[408px] py-8 md:pb-16">
          {children}
        </div>
      </section>
    </main>
  );
}

function FormError({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

function RecoveryRequest({ email, setEmail, onBack }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const busy = status === "pending";
  async function request(event) {
    event.preventDefault();
    if (busy || !email.trim()) return;
    setStatus("pending");
    setError("");
    try {
      await base44.auth.requestPasswordReset(email);
      setStatus("sent");
    } catch (err) {
      setStatus("idle");
      setError(isTooManyAttemptsError(err) ? "auth.tooManyAttempts" : "auth.sendResetFailed");
    }
  }
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold tracking-tight">{t(status === "sent" ? "auth.sentTitle" : "auth.recoverTitle")}</h1>
      {status === "sent" ? <p role="status" className="leading-relaxed text-slate-600">{t("auth.sentHint")}</p> : (
        <form className="space-y-5" onSubmit={request}>
          <p className="text-sm leading-relaxed text-slate-600">{t("auth.recoverIntro")}</p>
          <label className="block text-sm font-bold">{t("auth.email")}
            <input className={field} type="email" required autoFocus autoComplete="email" autoCapitalize="none"
              name="email" disabled={busy} value={email} onChange={(event) => { setError(""); setEmail(event.target.value); }} />
          </label>
          <FormError message={error && t(error)} />
          <button type="submit" className={action} disabled={busy}>{t(busy ? "auth.sendingReset" : "auth.sendReset")}</button>
        </form>
      )}
      <button type="button" className="flex items-center gap-2 text-sm font-semibold hover:underline" onClick={onBack} disabled={busy}>
        <ArrowLeft size={16} />{t("auth.backToSignIn")}
      </button>
    </div>
  );
}

function NewPassword({ done, setDone }) {
  const { t } = useLanguage();
  const { user, logout, completeRecovery } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("password") || "");
    if (password.length < MINIMUM_PASSWORD_LENGTH) return setError("auth.passwordTooShort");
    if (password !== fields.get("confirmation")) return setError("auth.passwordsDoNotMatch");
    setBusy(true);
    setError("");
    try {
      await base44.auth.finishPasswordReset(user.id, password);
      form.reset();
      setDone(true);
      completeRecovery();
    } catch (err) {
      setError(isTooManyAttemptsError(err) ? "auth.tooManyAttempts" : "auth.resetFailed");
    } finally {
      setBusy(false);
    }
  }
  if (done) return (
    <div className="space-y-6">
      <h1 role="status" className="text-2xl font-extrabold">{t("auth.resetDone")}</h1>
      <button type="button" className={action} onClick={() => setDone(false)}>{t("auth.continueApp")}</button>
      <button type="button" className="w-full text-sm font-semibold hover:underline" onClick={logout}>{t("auth.signOut")}</button>
    </div>
  );
  return (
    <form className="space-y-5" onSubmit={save} onChange={() => setError("")}>
      <h1 className="text-3xl font-extrabold tracking-tight">{t("auth.resetTitle")}</h1>
      <p className="break-all text-sm text-slate-600">{user.email}</p>
      <input type="email" name="username" value={user.email} autoComplete="username" hidden readOnly />
      {[["password", "settings.newPassword"], ["confirmation", "auth.confirmPassword"]].map(([name, label]) => (
        <label key={name} className="block text-sm font-bold">{t(label)}
          <input name={name} className={field} required disabled={busy} autoComplete="new-password" type="password" minLength={MINIMUM_PASSWORD_LENGTH} />
        </label>
      ))}
      <p className="text-sm text-slate-600">{t("auth.passwordRequirement", { count: MINIMUM_PASSWORD_LENGTH })}</p>
      <FormError message={error && t(error)} />
      <button className={action} disabled={busy} type="submit">{busy && <Loader2 className="animate-spin" size={16} />}{t("auth.resetAction")}</button>
      <button className="w-full text-sm font-semibold hover:underline" type="button" disabled={busy} onClick={logout}>{t("auth.resetCancelled")}</button>
    </form>
  );
}

function AccountForm() {
  const { t } = useLanguage();
  const { signInWithGitHub, signInWithPassword, signUpWithPassword, resendSignupConfirmation } = useAuth();
  const [register, setRegister] = useState(false);
  const [recover, setRecover] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(null);
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const [confirmationNotice, setConfirmationNotice] = useState("");
  const [errorKey, setError] = useState(() => {
    const error = consumeAuthRedirectError();
    if (error?.code === "recovery_invalid") return "auth.recoveryInvalid";
    if (error) return isOAuthRedirectError(error) ? "auth.githubSignInFailed" : "auth.signInFailed";
    return "";
  });
  const busy = Boolean(pending);

  useEffect(() => {
    const restore = () => setPending((state) => state === "github" ? null : state);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  if (recover) return <RecoveryRequest email={email} setEmail={setEmail} onBack={() => setRecover(false)} />;

  function switchMode(next) {
    if (next === register || busy) return;
    setRegister(next);
    setPassword("");
    setConfirmation("");
    setVisible(false);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!email.trim() || !password || busy) return;
    if (register && password.length < MINIMUM_PASSWORD_LENGTH) return setError("auth.passwordTooShort");
    if (register && password !== confirmation) return setError("auth.passwordsDoNotMatch");
    setError("");
    setConfirmationNotice("");
    setPending("email");
    const submittedEmail = email.trim().toLowerCase();
    try {
      const authenticate = register ? signUpWithPassword : signInWithPassword;
      const result = await authenticate(submittedEmail, password);
      if (register && result?.confirmationRequired) {
        setConfirmationEmail(submittedEmail);
        setConfirmationNotice("auth.confirmationRequested");
        setRegister(false);
        setVisible(false);
        setPassword("");
        setConfirmation("");
      }
    } catch (error) {
      if (isTooManyAttemptsError(error)) setError("auth.tooManyAttempts");
      else if (error.code === "auth_timeout" || error.name === "AuthRetryableFetchError") setError("auth.network");
      else if (error.code === "email_not_confirmed") {
        setConfirmationEmail(submittedEmail);
        setError("auth.confirmEmail");
      }
      else if (register && ["user_already_exists", "email_exists"].includes(error.code)) setError("auth.duplicate");
      else if (register && isInvalidEmailError(error)) setError("auth.invalidEmail");
      else if (register && isWeakPasswordError(error)) setError("auth.passwordTooShort");
      else if (!register && isInvalidCredentialsError(error)) setError("auth.invalidCredentials");
      else setError(register ? "auth.registrationFailed" : "auth.signInFailed");
    } finally {
      setPending(null);
    }
  }

  async function resendConfirmation() {
    if (!confirmationEmail || busy) return;
    setPending("resend");
    setError("");
    setConfirmationNotice("");
    try {
      await resendSignupConfirmation(confirmationEmail);
      setConfirmationNotice("auth.confirmationRequested");
    } catch (error) {
      if (isTooManyAttemptsError(error)) setError("auth.tooManyAttempts");
      else if (error.code === "auth_timeout" || error.name === "AuthRetryableFetchError") setError("auth.network");
      else setError("auth.resendConfirmationFailed");
    } finally {
      setPending(null);
    }
  }

  async function github() {
    if (busy) return;
    setPending("github");
    setError("");
    try {
      await signInWithGitHub();
    } catch {
      setError("auth.githubSignInFailed");
      setPending(null);
    }
  }

  return (
    <>
      <h1 className="text-[32px] font-extrabold leading-tight tracking-tight sm:text-4xl">
        {t(register ? "auth.signUpTitle" : "auth.signInTitle")}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">{t(register ? "auth.signUpHint" : "auth.signInHint")}</p>
      <div role="tablist" aria-label={t("auth.emailAccount")} className="my-6 grid grid-cols-2 rounded-xl bg-[#eaf1ec] p-1">
        {[false, true].map((mode) => (
          <button key={String(mode)} id={mode ? "sign-up" : "sign-in"} type="button" role="tab"
            aria-selected={mode === register} aria-controls="credentials" tabIndex={mode === register ? 0 : -1}
            disabled={busy} onClick={() => switchMode(mode)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === "End" || (event.key !== "Home" && !register);
              switchMode(next);
              document.getElementById(next ? "sign-up" : "sign-in")?.focus();
            }}
            className={`rounded-[9px] px-2 py-2.5 text-sm font-bold transition ${mode === register ? "bg-white text-[#104c3d] shadow-sm" : "text-[#50695e] hover:text-emerald-900"}`}>
            {t(mode ? "auth.signUp" : "auth.signIn")}
          </button>
        ))}
      </div>
      <div id="credentials" role="tabpanel" aria-labelledby={register ? "sign-up" : "sign-in"}>
        <form onSubmit={submit} aria-busy={busy} className="space-y-5 text-sm font-semibold" onChange={() => setError("")}>
          <FormError message={errorKey && t(errorKey, { count: MINIMUM_PASSWORD_LENGTH })} />
          {confirmationNotice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{t(confirmationNotice)}</p>}
          <div>
            <label htmlFor="auth-email">{t("auth.email")}</label>
            <input id="auth-email" className={field} type="email" name="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
              placeholder={t("auth.emailPlaceholder")} required disabled={busy} value={email} onChange={(event) => {
                setEmail(event.target.value);
                setConfirmationEmail("");
                setConfirmationNotice("");
              }} />
          </div>
          <div>
            <label htmlFor="auth-password">{t("auth.password")}</label>
            <div className="relative">
              <input id="auth-password" name="password" required disabled={busy} className={field + " pr-12"}
                type={visible ? "text" : "password"} placeholder={t("auth.passwordPlaceholder")}
                autoComplete={register ? "new-password" : "current-password"} minLength={register ? MINIMUM_PASSWORD_LENGTH : undefined}
                value={password} onChange={(event) => setPassword(event.target.value)} />
              <button type="button" className="absolute bottom-0 right-0 grid h-12 w-12 place-items-center rounded-xl text-slate-500 hover:text-emerald-800"
                onClick={() => setVisible(!visible)} aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}>
                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {register && <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-slate-600">
              {password.length >= MINIMUM_PASSWORD_LENGTH && <Check size={14} aria-hidden />}{t("auth.passwordRequirement", { count: MINIMUM_PASSWORD_LENGTH })}
            </p>}
          </div>
          {register && (
            <div>
              <label htmlFor="auth-confirmation">{t("auth.confirmPassword")}</label>
              <input id="auth-confirmation" name="password_confirmation" autoComplete="new-password" className={field}
                type={visible ? "text" : "password"} placeholder={t("auth.confirmPasswordPlaceholder")} minLength={MINIMUM_PASSWORD_LENGTH}
                required disabled={busy} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            </div>
          )}
          <button type="submit" className={action} disabled={busy}>
            {pending === "email" ? <><Loader2 className="animate-spin" size={18} />{t(register ? "auth.creatingAccount" : "auth.signingIn")}</>
              : <>{t(register ? "auth.createAccount" : "auth.signIn")}<ArrowRight aria-hidden size={18} /></>}
          </button>
          {confirmationEmail && (
            <button type="button" onClick={resendConfirmation} disabled={busy}
              className="min-h-11 w-full text-center font-semibold text-emerald-900 hover:underline disabled:opacity-50">
              {t(pending === "resend" ? "auth.resendingConfirmation" : "auth.resendConfirmation")}
            </button>
          )}
        </form>
        {githubEnabled && (
          <>
            <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
              <span className="h-px flex-1 bg-slate-200" />{t("auth.or")}<span className="h-px flex-1 bg-slate-200" />
            </div>
            <button type="button" onClick={github} disabled={busy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#cdd9d1] bg-white text-sm font-bold text-slate-800 hover:bg-slate-50">
              {pending === "github" ? <><Loader2 size={18} className="animate-spin" />{t("auth.signingInWithGitHub")}</>
                : <><Github size={19} aria-hidden />{t("auth.continueWithGitHub")}</>}
            </button>
          </>
        )}
        {!register && recoveryEnabled && (
          <button type="button" disabled={busy} onClick={() => {
            setError(""); setPassword(""); setVisible(false); setRecover(true);
          }} className="mt-4 min-h-11 w-full text-center text-sm font-semibold text-emerald-900 hover:underline">
            {t("auth.forgot")}
          </button>
        )}
        {!register && !recoveryEnabled && (
          <details className="mt-6 text-center text-sm text-[#346652]">
            <summary className="inline-block cursor-pointer list-none font-semibold hover:underline">{t("auth.help")}</summary>
            <p className="mt-2 text-left leading-6 text-slate-600">{t("auth.passwordRecoveryUnavailable")}</p>
          </details>
        )}
      </div>
    </>
  );
}

function RoleSetup() {
  const { user, logout, refreshUser } = useAuth();
  const { t } = useLanguage();
  const [step, setStep] = useState(null);
  const [className, setClassName] = useState("");
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const teacher = step === "teacher";

  async function finish(skip = false) {
    if (saving || (teacher && !className.trim())) return;
    if (!teacher && !skip && !/^[A-Z2-9]{6}$/.test(code)) return setError("auth.codeInvalid");
    setSaving(true);
    setError("");
    try {
      if (teacher) await base44.operations.createClassroom(className.trim());
      else await base44.operations.joinClassroom(skip ? null : code);
      if (!await refreshUser()) throw new Error("Profile unavailable");
    } catch (failure) {
      const invalid = failure.message?.includes("Class code not found");
      setError(teacher ? "auth.createClassFailed" : invalid ? "auth.codeInvalid" : "auth.joinFailed");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {step && <button type="button" disabled={saving} className="mb-6 inline-flex items-center gap-2 text-sm font-semibold"
        onClick={() => { setError(""); setStep(null); }}><ArrowLeft size={16} />{t("common.back")}</button>}
      <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
        {t(!step ? "auth.chooseRole" : teacher ? "auth.createClass" : "auth.joinClass")}
      </h1>
      <p className="mt-3 break-words text-sm text-slate-600">
        {step ? t(teacher ? "auth.codeAfter" : "auth.joinClassDescription") : user.email}
      </p>
      {!step ? (
        <div className="mt-8 space-y-4">
          {[{ role: "student", Icon: GraduationCap }, { role: "teacher", Icon: Users }].map(({ role, Icon }) => (
            <button type="button" key={role} onClick={() => setStep(role)} disabled={saving}
              className="flex w-full items-center gap-3 rounded-2xl border border-emerald-900/20 bg-white p-4 text-left transition hover:border-emerald-700 hover:bg-emerald-50">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e8f4e8]"><Icon size={24} /></span>
              <span className="flex-1">
                <span className="block font-bold">{t(`auth.${role}Choice`)}</span>
                <span className="mt-1 block text-sm leading-5 text-slate-600">{t(`auth.${role}Description`)}</span>
              </span>
              <ChevronRight size={18} className="shrink-0" />
            </button>
          ))}
        </div>
      ) : (
        <form className="mt-7 space-y-5" onSubmit={(event) => { event.preventDefault(); void finish(); }}>
          <label className="block text-sm font-bold" htmlFor="class-input">
            {t(teacher ? "auth.className" : "auth.classCodeOptional")}
            <input id="class-input" className={field} autoFocus autoComplete="off" maxLength={teacher ? 100 : 6}
              value={teacher ? className : code} placeholder={t(teacher ? "auth.classNamePlaceholder" : "auth.codePlaceholder")}
              disabled={saving} onChange={(event) => {
                if (teacher) setClassName(event.target.value);
                else setCode(event.target.value.trim().toUpperCase());
                setError("");
              }} />
          </label>
          <FormError message={error && t(error)} />
          <button type="submit" disabled={saving || !(teacher ? className.trim() : code)} className={action}>
            {saving && <Loader2 size={16} className="animate-spin" />}
            {t(teacher ? "auth.createClassContinue" : "auth.joinContinue")}
          </button>
          {!teacher && <button type="button" disabled={saving} onClick={() => finish(true)}
            className="w-full py-2 text-sm font-semibold hover:underline">{t("auth.skipClass")}</button>}
        </form>
      )}
      <button type="button" className="mx-auto mt-8 flex items-center gap-2 p-2 text-sm text-slate-600 hover:text-red-700"
        disabled={saving} onClick={() => void logout()}><LogOut size={16} />{t("auth.signOut")}</button>
    </>
  );
}

export default function AuthGuard({ children }) {
  const [passwordSaved, setPasswordSaved] = useState(false);
  const { user, isAuthenticated, isLoadingAuth, recovering } = useAuth();
  if (isLoadingAuth) return <div role="status" className="grid min-h-screen place-items-center"><Loader2 className="animate-spin" /></div>;
  if (!isAuthenticated || !user) return <AuthShell><AccountForm /></AuthShell>;
  if (recovering || passwordSaved) return <AuthShell><NewPassword key={user.id} done={passwordSaved} setDone={setPasswordSaved} /></AuthShell>;
  if (!user.app_role && user.role !== "admin") return <AuthShell><RoleSetup key={user.id} /></AuthShell>;
  return children;
}
