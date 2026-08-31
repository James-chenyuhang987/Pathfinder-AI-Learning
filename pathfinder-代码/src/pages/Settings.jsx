import React from "react";
import { Check, Compass, Languages, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { navigateToPage } from "@/utils";
import { useLanguage } from "@/lib/LanguageContext";

const LANGUAGE_OPTIONS = [
  { value: "en", labelKey: "settings.english", detail: "English" },
  { value: "zh-CN", labelKey: "settings.chinese", detail: "简体中文" },
];

export default function Settings() {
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
              <Languages className="h-5 w-5 text-violet-500" />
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
                        ? "border-violet-300 bg-violet-50 ring-2 ring-violet-100"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span>
                      <span className="block font-semibold text-slate-800">{t(option.labelKey)}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{option.detail}</span>
                    </span>
                    {selected && (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-500 text-white">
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

        <Card className="border-0 shadow-sm">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-violet-50">
                <Compass className="h-5 w-5 text-violet-600" />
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
        </Card>

        <Card className="border-0 shadow-sm">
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
        </Card>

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
      </div>
    </div>
  );
}
