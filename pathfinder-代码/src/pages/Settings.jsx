import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import SignOutButton from "@/components/SignOutButton";
import { Check, Compass, Languages, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { navigateToPage } from "@/utils";
import { useLanguage } from "@/lib/LanguageContext";

const LANGUAGE_OPTIONS = [
  { value: "en", labelKey: "settings.english", detail: "English" },
  { value: "zh-CN", labelKey: "settings.chinese", detail: "简体中文" },
];

function ClassSettings() {
  const { t } = useLanguage();
  const { user, refreshUser } = useAuth();
  const current = user.joined_class_code;
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data: classroom } = useQuery({
    queryKey: ["membership", user.id, current],
    enabled: Boolean(current),
    queryFn: () => base44.operations.classroomInfo(current),
  });

  async function update(next) {
    if (saving || (next !== null && !/^[A-Z2-9]{6}$/.test(next))) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await base44.operations.joinClassroom(next);
      await refreshUser();
      setCode("");
      setSaved(true);
    } catch (failure) {
      setError(failure.message?.includes("Class code not found") ? "auth.codeInvalid" : "settings.manageError");
    } finally {
      setPending(null);
      setSaving(false);
    }
  }

  function requestChange(event) {
    event.preventDefault();
    if (saving || pending) return;
    setSaved(false);
    if (!/^[A-Z2-9]{6}$/.test(code)) return setError("auth.codeInvalid");
    if (current) setPending("switch");
    else void update(code);
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-lg text-slate-800">{t("settings.class")}</CardTitle>
        <p className="break-words text-sm text-slate-600">
          {current ? <>{t("settings.currentClass")} · {classroom?.class_name} <strong className="font-mono">{current}</strong></>
            : t("settings.noClass")}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={requestChange} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm font-semibold" htmlFor="settings-code">
            {t("settings.code")}
            <input id="settings-code" maxLength={6} placeholder="ABC234" autoComplete="off"
              disabled={saving || !!pending} className="mt-2 block w-full min-w-24 max-w-xs rounded-lg border p-2 font-mono uppercase"
              value={code} onChange={(event) => { setCode(event.target.value.trim().toUpperCase()); setError(""); setSaved(false); }} />
          </label>
          <Button type="submit" disabled={saving || !!pending || !code || code === current}>
            {t(current ? "settings.switch" : "settings.join")}
          </Button>
          {current && <Button type="button" variant="outline" className="text-red-700" disabled={saving || !!pending}
            onClick={() => { setPending("leave"); setSaved(false); setError(""); }}>{t("settings.leave")}</Button>}
        </form>
        {pending && (
          <div role="alert" className="space-y-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
            <p>{pending === "leave" ? t("settings.leavePrompt", { code: current }) : t("settings.switchPrompt", { current, next: code })}</p>
            <div className="flex gap-3">
              <Button disabled={saving} onClick={() => update(pending === "leave" ? null : code)}>{t("settings.confirm")}</Button>
              <Button variant="outline" disabled={saving} onClick={() => setPending(null)}>{t("settings.cancel")}</Button>
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
        {saved && <p role="status" className="text-sm text-emerald-800">{t("settings.classUpdated")}</p>}
      </CardContent>
    </Card>
  );
}

function PasswordSettings() {
  const { t } = useLanguage();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function change(event) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get("next") !== data.get("confirmation")) return setMessage("auth.passwordsDoNotMatch");
    setSaving(true);
    setMessage("");
    try {
      await base44.auth.changePassword(data.get("current"), data.get("next"));
      form.reset();
      setMessage("settings.passwordUpdated");
    } catch {
      setMessage("settings.passwordFailed");
    } finally {
      setSaving(false);
    }
  }
  const success = message === "settings.passwordUpdated";
  return (
    <details className="rounded-xl bg-white p-5 shadow-sm">
      <summary className="cursor-pointer font-bold">{t("settings.changePassword")}</summary>
      <form onSubmit={change} onChange={() => setMessage("")} className="mt-4 max-w-sm space-y-4">
        {[["current", "settings.currentPassword"], ["next", "settings.newPassword"], ["confirmation", "auth.confirmPassword"]].map(([name, key]) => (
          <label key={name} className="block text-sm font-semibold">{t(key)}
            <input type="password" name={name} autoComplete={name === "current" ? "current-password" : "new-password"}
              className="mt-1.5 block w-full rounded-lg border p-2" required minLength={name === "current" ? undefined : 8} disabled={saving} />
          </label>
        ))}
        {message && <p role={success ? "status" : "alert"} className={success ? "text-emerald-800" : "text-red-700"}>{t(message)}</p>}
        <Button type="submit" disabled={saving}>{t("common.save")}</Button>
      </form>
    </details>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const student = user.app_role === "student";
  const { language, setLanguage, t } = useLanguage();

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">{t("settings.title")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t("settings.subtitle")}</p>
        </div>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-slate-800">
              <Languages className="h-5 w-5 text-emerald-500" />
              {t("settings.language")}
            </CardTitle>
            <p className="text-sm text-slate-500">{t("settings.languageDescription")}</p>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              {LANGUAGE_OPTIONS.map((option) => {
                const selected = language === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setLanguage(option.value)}
                    aria-pressed={selected}
                    className={`flex items-center justify-between rounded-xl border px-4 py-4 text-left transition ${
                      selected
                        ? "border-emerald-300 bg-emerald-50 ring-2 ring-emerald-100"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span>
                      <span className="block font-semibold text-slate-800">{t(option.labelKey)}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{option.detail}</span>
                    </span>
                    {selected && (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-slate-400">{t("settings.savedLocally")}</p>
          </CardContent>
        </Card>

        {student && <ClassSettings />}
        {student && <Card className="border-0 shadow-sm">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-50">
                <Compass className="h-5 w-5 text-emerald-600" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-800">{t("settings.tutorial")}</h2>
                <p className="mt-1 text-sm text-slate-500">{t("settings.tutorialDescription")}</p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => navigateToPage(
                "Dashboard",
                new URLSearchParams({ tutorial: "1" }),
              )}
            >
              {t("settings.openTutorial")}
            </Button>
          </CardContent>
        </Card>}

        {student && <Card className="border-0 shadow-sm">
          <CardContent className="flex gap-3 p-5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-amber-50">
              <Languages className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-800">{t("settings.courseLanguageTitle")}</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                {t("settings.courseLanguageDescription")}
              </p>
            </div>
          </CardContent>
        </Card>}

        <Card className="border-0 shadow-sm">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-sky-50">
                <UserRound className="h-5 w-5 text-sky-600" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-800">{t("settings.account")}</h2>
                <p className="mt-1 text-sm text-slate-500">{t("settings.accountDescription")}</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => navigateToPage("Profile")}>
              {t("settings.openProfile")}
            </Button>
          </CardContent>
        </Card>
        {user.hasEmailIdentity && <PasswordSettings />}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm">
          <span className="min-w-0 break-all text-sm text-slate-600">{user.email}</span>
          <SignOutButton className="text-red-700" />
        </div>
      </div>
    </div>
  );
}
