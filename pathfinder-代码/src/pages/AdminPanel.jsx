import React from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { navigateToPage } from "@/utils";
import { ArrowLeft, Users, BookOpen, Zap, Trophy, Copy, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

function CopyId({ id }) {
  const [copied, setCopied] = React.useState(false);
  const { t } = useLanguage();
  const [manual, setManual] = React.useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(id); }
    catch { setManual(true); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  if (manual) return <input aria-label={t("admin.copyId")} readOnly value={id} onFocus={(event) => event.target.select()} className="w-32 rounded border p-1 text-xs" />;
  return (
    <button title={id} aria-label={t("admin.copyId")} onClick={copy} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-600 font-mono transition-colors">
      {copied ? <CheckCircle className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
      <span className="truncate max-w-[120px]">{id}</span>
    </button>
  );
}

export default function AdminPanel() {
  const { user } = useAuth();
  const { t, formatDate } = useLanguage();
  const isAdmin = user?.role === "admin";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-overview", user?.id],
    queryFn: () => base44.operations.getAdminOverview(),
    enabled: isAdmin,
  });

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm text-center bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-slate-800">{t("access.adminRequired")}</h1>
          <p className="text-sm text-slate-500 mt-2">
            {t("access.adminDescription")}
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) return <p role="status" className="p-8 text-center">{t("common.loading")}</p>;
  if (isError || !data) return (
    <div className="space-y-4 p-8 text-center">
      <p role="alert">{t("admin.unavailable")}</p>
      <Button onClick={() => refetch()}>{t("auth.retry")}</Button>
    </div>
  );
  const { users, plans, completed, sessions: convList } = data;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <Button variant="ghost" onClick={() => navigateToPage("Dashboard")} className="text-slate-500 gap-2">
            <ArrowLeft className="w-4 h-4" /> {t("common.back")}
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <Users className="w-6 h-6 text-slate-600" /> {t("admin.title")}
            </h1>
            <p className="text-sm text-slate-500">{t("admin.summary", { users: users.length, plans })}</p>
          </div>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[
            { label: t("admin.totalUsers"), value: users.length, icon: Users, color: "text-blue-600", bg: "bg-blue-50" },
            { label: t("admin.learningPlans"), value: plans, icon: BookOpen, color: "text-violet-600", bg: "bg-violet-50" },
            { label: t("admin.agentSessions"), value: convList.length, icon: Zap, color: "text-amber-600", bg: "bg-amber-50" },
            { label: t("admin.completedDays"), value: completed, icon: Trophy, color: "text-emerald-600", bg: "bg-emerald-50" },
          ].map((stat, i) => (
            <Card key={i} className="border-0 shadow-sm">
              <CardContent className="p-4 flex flex-wrap items-center gap-3">
                <div className={`w-10 h-10 ${stat.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                  <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <div>
                  <p className="text-xs text-slate-500">{stat.label}</p>
                  <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* User table */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t("admin.usersAndPlans")}</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {users.length === 0 ? (
              <div className="py-12 text-center text-slate-500">{t("admin.noUsers")}</div>
            ) : (
              <div className="divide-y divide-slate-50">
                {users.map((user, i) => (
                  <div key={i} className="p-4 hover:bg-slate-50 transition-colors">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex min-w-0 items-center gap-2 mb-1">
                          <div className="w-8 h-8 bg-slate-200 rounded-full flex items-center justify-center text-sm font-bold text-slate-600 flex-shrink-0">
                            {user.email[0]?.toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800 break-all">{user.email}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs text-slate-500">{t("admin.planCount", { count: user.plans.length })}</span>
                              <span className="text-xs text-slate-300">·</span>
                              <span className="text-xs text-emerald-600 font-medium">{t("admin.daysDone", { count: user.totalDays })}</span>
                              {user.sessions > 0 && (
                                <>
                                  <span className="text-xs text-slate-300">·</span>
                                  <span className="text-xs text-violet-600 font-medium">
                                    {t("admin.aiSessionCount", { count: user.sessions })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Plans for this user */}
                        <div className="sm:ml-10 space-y-1.5 mt-2">
                          {user.plans.map(plan => (
                            <div key={plan.id} className="flex items-center gap-2 bg-white border border-slate-100 rounded-lg p-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-xs font-medium text-slate-700 truncate">{plan.program_name}</p>
                                  <Badge className={`text-xs flex-shrink-0 ${
                                    plan.status === 'active' ? 'bg-emerald-100 text-emerald-700' :
                                    plan.status === 'completed' ? 'bg-blue-100 text-blue-700' :
                                    'bg-slate-100 text-slate-600'
                                  }`}>
                                    {t(`status.${plan.status}`)}
                                  </Badge>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 mt-0.5">
                                  <span className="text-xs text-slate-500">{t("common.day", { day: plan.current_day })} · {plan.total_duration}</span>
                                  <CopyId id={plan.id} />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <CopyId id={user.id} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Agent Conversations */}
        {Array.isArray(convList) && convList.length > 0 && (
          <Card className="border-0 shadow-sm mt-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="w-4 h-4 text-violet-600" /> {t("admin.agentConversations")}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-slate-50">
                {convList.slice(0, 50).map((conv, i) => (
                  <div key={i} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere] hover:bg-slate-50">
                    <div>
                      <p className="text-sm font-medium text-slate-700">{conv.metadata?.name || t("admin.untitledSession")}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <p className="text-xs text-slate-500">{conv.email || t("forum.anonymous")}</p>
                        <CopyId id={conv.id} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500">{t("admin.messageCount", { count: conv.messages })}</span>
                      <span className="text-xs text-slate-300">{conv.created_at ? formatDate(conv.created_at) : ""}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
