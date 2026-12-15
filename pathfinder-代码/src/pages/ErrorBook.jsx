import React from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useQueryClient } from "@tanstack/react-query";
import { usePlanMistakes } from "@/hooks/use-plan-history";
import { navigateToPage } from "@/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, BookMarked, Filter, RotateCcw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ErrorBookTable from "../components/learning/ErrorBookTable";
import { useActivePlan } from "@/hooks/use-active-plan";
import { useLanguage } from "@/lib/LanguageContext";

export default function ErrorBook() {
  const [filter, setFilter] = React.useState("all");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const queryClient = useQueryClient();
  const { t } = useLanguage();

  const { data: plan, isLoading: planLoading, isError: planError, refetch: reloadPlan } = useActivePlan();

  const { data: errors = [], isLoading, isError, refetch } = usePlanMistakes(plan?.id, true);

  const [updating, setUpdating] = React.useState(null);
  const [failed, setFailed] = React.useState(false);

  const handleToggleReview = async (error) => {
    if (updating) return;
    setFailed(false);
    setUpdating(error.id);
    try {
      const updated = await base44.entities.ErrorBookEntry.update(error.id, {
        review_completed: !error.review_completed,
      });
      await queryClient.cancelQueries({ queryKey: ["errors", plan.id] });
      queryClient.setQueriesData({ queryKey: ["errors", plan.id] }, (entries) =>
        Array.isArray(entries) ? entries.map((entry) => entry.id === error.id
          ? { ...entry, review_completed: updated.review_completed } : entry) : entries);
    } catch {
      setFailed(true);
    } finally {
      setUpdating(null);
    }
  };

  if (planLoading || isLoading) return <p role="status" className="p-8">{t("common.loading")}</p>;
  if (planError || isError) return (
    <div className="space-y-3 p-8 text-center">
      <p role="alert">{t("learning.loadFailed")}</p>
      <Button onClick={() => planError ? reloadPlan() : refetch()}>{t("auth.retry")}</Button>
    </div>
  );

  const filteredErrors = errors.filter(e => {
    if (filter === "unreviewed" && e.review_completed) return false;
    if (filter === "reviewed" && !e.review_completed) return false;
    if (typeFilter === "basic" && e.question_type !== "basic") return false;
    if (typeFilter === "advanced" && e.question_type !== "advanced") return false;
    return true;
  });

  // Group errors by core test point
  const errorsByPoint = Object.create(null);
  errors.forEach(e => {
    if (!errorsByPoint[e.core_test_point]) errorsByPoint[e.core_test_point] = 0;
    errorsByPoint[e.core_test_point]++;
  });
  const topPoints = Object.entries(errorsByPoint).sort(([,a],[,b]) => b - a).slice(0, 5);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Top bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            onClick={() => navigateToPage("Dashboard")}
            className="text-slate-500 gap-2"
          >
            <ArrowLeft className="w-4 h-4" /> {t("nav.dashboard")}
          </Button>
          <div className="flex items-center gap-2">
            <BookMarked className="w-5 h-5 text-red-500" />
            <h1 className="text-xl font-bold text-slate-800">{t("errorBook.title")}</h1>
            <Badge variant="outline">{t("errorBook.total", { count: errors.length })}</Badge>
          </div>
          <Button asChild variant="outline" className="gap-2">
            <Link to="/TodayReview"><RotateCcw size={16} aria-hidden />{t("review.title")}</Link>
          </Button>
        </div>

        {/* High frequency error points */}
        {topPoints.length > 0 && (
          <Card className="border-0 shadow-sm mb-6">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-slate-500">
                ⚠️ {t("errorBook.highFrequency")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {topPoints.map(([point, count]) => (
                  <Badge key={point} variant="outline" className="border-red-200 text-red-700 bg-red-50">
                    {point} ({count}×)
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger aria-label={t("errorBook.allStatus")} className="w-36 bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("errorBook.allStatus")}</SelectItem>
                <SelectItem value="unreviewed">{t("errorBook.unreviewed")}</SelectItem>
                <SelectItem value="reviewed">{t("errorBook.reviewed")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger aria-label={t("errorBook.allTypes")} className="w-36 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("errorBook.allTypes")}</SelectItem>
              <SelectItem value="basic">{t("errorBook.basic")}</SelectItem>
              <SelectItem value="advanced">{t("errorBook.advanced")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {failed && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{t("errorBook.updateFailed")}</p>}
        {/* Error table */}
        <Card className="border-0 shadow-sm">
          <CardContent className="p-0">
            <ErrorBookTable
              updating={updating}
              errors={filteredErrors}
              onToggleReview={handleToggleReview}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
