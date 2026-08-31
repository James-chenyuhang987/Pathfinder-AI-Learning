import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  Mail,
  ShoppingBag,
  Settings,
  Target,
  UserRound,
  Coins,
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import {
  activePlanForUserQueryKey,
  fetchActivePlanForUser,
} from "@/lib/learning-plans";
import { navigateToPage } from "@/utils";
import { FramedAvatar } from "@/components/rewards/FramedAvatar";

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function calculateStreak(records) {
  const completedDates = new Set(
    records
      .filter((record) => record.status === "completed" && record.date)
      .map((record) => record.date),
  );
  const cursor = new Date();
  if (!completedDates.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (completedDates.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getRole(user) {
  if (user?.role === "admin") return "admin";
  return user?.app_role === "teacher" ? "teacher" : "student";
}

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const { formatDate, t } = useLanguage();
  const { toast } = useToast();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const isStudent = user?.app_role !== "teacher";

  useEffect(() => {
    setFullName(user?.full_name || "");
  }, [user?.full_name]);

  const { data: activePlan = null, isLoading: planLoading } = useQuery({
    queryKey: activePlanForUserQueryKey(user?.id),
    queryFn: () => fetchActivePlanForUser(user.id),
    enabled: Boolean(user?.id) && isStudent,
  });

  const { data: records = [], isLoading: recordsLoading } = useQuery({
    queryKey: ["profile", "check-ins", activePlan?.id],
    queryFn: () => base44.entities.CheckInRecord.filter({ plan_id: activePlan.id }, "-day_number", 1000),
    enabled: Boolean(activePlan?.id),
  });

  const { data: errors = [], isLoading: errorsLoading } = useQuery({
    queryKey: ["profile", "errors", activePlan?.id],
    queryFn: () => base44.entities.ErrorBookEntry.filter({ plan_id: activePlan.id }, "-error_date", 1000),
    enabled: Boolean(activePlan?.id),
  });

  const stats = useMemo(() => {
    const completed = records.filter((record) => record.status === "completed");
    const scored = completed
      .map((record) => record.overall_accuracy ?? record.basic_accuracy)
      .filter((accuracy) => accuracy != null);
    const averageAccuracy = scored.length
      ? Math.round(scored.reduce((sum, accuracy) => sum + accuracy, 0) / scored.length)
      : 0;

    return {
      completedDays: completed.length,
      averageAccuracy,
      streak: calculateStreak(records),
      unreviewedErrors: errors.filter((error) => !error.review_completed).length,
    };
  }, [errors, records]);

  const role = getRole(user);
  const roleLabel = t(`profile.${role}`);
  const initials = (user?.full_name || user?.email || "P")
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const dataLoading = planLoading || recordsLoading || errorsLoading;

  const handleSave = async (event) => {
    event.preventDefault();
    const name = fullName.trim();
    if (!name) {
      setNameError(t("profile.nameRequired"));
      return;
    }
    if (name.length > 80) {
      setNameError(t("profile.nameTooLong"));
      return;
    }

    setSaving(true);
    setNameError("");
    try {
      await base44.auth.updateMe({ full_name: name });
      await refreshUser();
      toast({ title: t("profile.saved") });
    } catch (error) {
      console.error("Could not update profile.", error);
      toast({
        title: t("profile.saveFailed"),
        description: error.message || t("common.error"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const statCards = [
    {
      label: t("profile.completedDays"),
      value: dataLoading ? "—" : stats.completedDays,
      icon: CheckCircle2,
      color: "bg-emerald-50 text-emerald-600",
    },
    {
      label: t("profile.averageAccuracy"),
      value: dataLoading || !stats.completedDays ? "—" : `${stats.averageAccuracy}%`,
      icon: Target,
      color: "bg-sky-50 text-sky-600",
    },
    {
      label: t("profile.studyStreak"),
      value: dataLoading ? "—" : t("profile.streakDays", { count: stats.streak }),
      icon: Flame,
      color: "bg-orange-50 text-orange-600",
    },
    {
      label: t("profile.errorsToReview"),
      value: dataLoading ? "—" : stats.unreviewedErrors,
      icon: BookOpen,
      color: "bg-rose-50 text-rose-600",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">{t("profile.title")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t("profile.subtitle")}</p>
        </div>

        <Card className="overflow-hidden border-0 shadow-sm">
          <div className="h-24 bg-gradient-to-r from-slate-900 via-violet-950 to-slate-900" />
          <CardContent className="relative px-6 pb-6 pt-14 sm:pl-32 sm:pt-6">
            <FramedAvatar
              frameId={user?.active_avatar_frame_id}
              initials={initials}
              size="lg"
              className="absolute -top-10 left-6 border-4 border-white"
            />
            <div className="flex flex-col gap-4 sm:min-h-14 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-bold text-slate-800">
                  {user?.full_name || user?.email?.split("@")[0]}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{roleLabel}</Badge>
                  {isStudent && (
                    <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                      <Coins className="h-3.5 w-3.5" />
                      {t("profile.expBalance", { xp: user?.xp_balance || 0 })}
                    </span>
                  )}
                  <span className="flex min-w-0 items-center gap-1 text-xs text-slate-500">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span className="break-all">{user?.email}</span>
                  </span>
                </div>
              </div>
              {user?.created_date && (
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-slate-400">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                  {t("profile.memberSince")} {formatDate(user.created_date)}
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        {isStudent && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {statCards.map((stat) => (
              <Card key={stat.label} className="border-0 shadow-sm">
                <CardContent className="p-4">
                  <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-xl ${stat.color}`}>
                    <stat.icon className="h-5 w-5" />
                  </div>
                  <p className="text-2xl font-bold text-slate-800">{stat.value}</p>
                  <p className="mt-1 text-xs text-slate-500">{stat.label}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className={isStudent ? "grid gap-6 lg:grid-cols-5" : "max-w-2xl"}>
          {isStudent && (
            <Card className="border-0 shadow-sm lg:col-span-3">
              <CardHeader>
                <CardTitle className="text-lg text-slate-800">{t("profile.currentPlan")}</CardTitle>
              </CardHeader>
              <CardContent>
                {planLoading ? (
                  <p className="text-sm text-slate-400">{t("common.loading")}</p>
                ) : activePlan ? (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-xl font-bold text-slate-800">{activePlan.program_name}</h3>
                      {activePlan.start_date && (
                        <p className="mt-1 text-sm text-slate-500">
                          {t("profile.started", { date: formatDate(activePlan.start_date) })}
                        </p>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs uppercase tracking-wide text-slate-400">{t("profile.currentDay")}</p>
                        <p className="mt-1 font-semibold text-slate-700">
                          {t("common.day", { day: activePlan.current_day || 1 })}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs uppercase tracking-wide text-slate-400">{t("profile.dailyTime")}</p>
                        <p className="mt-1 font-semibold text-slate-700">
                          {t("profile.minutes", { count: activePlan.daily_available_minutes || 60 })}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => navigateToPage("DailyCheckIn")}>
                        {t("profile.continueLearning")}
                      </Button>
                      <Button variant="outline" onClick={() => navigateToPage("PlanView")}>
                        {t("profile.viewPlan")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center">
                    <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
                    <h3 className="mt-3 font-semibold text-slate-700">{t("profile.noPlan")}</h3>
                    <p className="mt-1 text-sm text-slate-500">{t("profile.noPlanDescription")}</p>
                    <Button className="mt-4" onClick={() => navigateToPage("Setup")}>
                      {t("common.setupPlan")}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className={isStudent ? "border-0 shadow-sm lg:col-span-2" : "border-0 shadow-sm"}>
            <CardHeader>
              <CardTitle className="text-lg text-slate-800">{t("profile.editProfile")}</CardTitle>
              <p className="text-sm text-slate-500">{t("profile.editDescription")}</p>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={handleSave}>
                <div className="space-y-2">
                  <Label htmlFor="profile-full-name">{t("profile.displayName")}</Label>
                  <div className="relative">
                    <UserRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="profile-full-name"
                      value={fullName}
                      onChange={(event) => {
                        setFullName(event.target.value);
                        setNameError("");
                      }}
                      maxLength={80}
                      placeholder={t("profile.displayNamePlaceholder")}
                      className="pl-9"
                    />
                  </div>
                  {nameError && <p className="text-xs text-red-500">{nameError}</p>}
                </div>
                <div className="space-y-2">
                  <Label>{t("profile.email")}</Label>
                  <Input value={user?.email || ""} disabled />
                </div>
                <div className="space-y-2">
                  <Label>{t("profile.role")}</Label>
                  <Input value={roleLabel} disabled />
                </div>
                <Button
                  type="submit"
                  disabled={saving || fullName.trim() === (user?.full_name || "").trim()}
                  className="w-full"
                >
                  {saving ? t("common.saving") : t("common.save")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-800">{t("profile.quickActions")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(isStudent
              ? [
                  { label: t("nav.dashboard"), page: "Dashboard", icon: Target },
                  { label: t("profile.continueLearning"), page: "DailyCheckIn", icon: CheckCircle2 },
                  { label: t("profile.reviewErrors"), page: "ErrorBook", icon: BookOpen },
                  { label: t("nav.shop"), page: "RewardShop", icon: ShoppingBag },
                ]
              : [
                  { label: t("nav.studentProgress"), page: "TeacherDashboard", icon: Target },
                  { label: t("profile.manageSettings"), page: "Settings", icon: Settings },
                ]
            ).map((action) => (
              <button
                key={action.page}
                type="button"
                onClick={() => navigateToPage(action.page)}
                className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <action.icon className="h-4 w-4 text-violet-500" />
                {action.label}
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
