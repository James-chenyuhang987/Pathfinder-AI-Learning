import React, { useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { Users, BookOpen, Trophy, BarChart3, ChevronDown, ChevronUp, Copy, CheckCircle, Hash, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { averageScore, overallScore, studyStreak } from "@/lib/study-progress";

function AccuracyPill({ value, label }) {
  if (value == null) return null;
  const color = value >= 85 ? "bg-emerald-100 text-emerald-700" : value >= 60 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700";
  return <span className={`text-xs px-2 py-0.5 rounded-full font-mono font-semibold ${color}`}>{label}: {value}%</span>;
}

function StudentCard({ email, plans, records }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const completedDays = records.filter(r => r.status === 'completed').length;
  const activePlan = plans.find(p => p.status === 'active');
  // The class query returns newest first across all plans. Day numbers reset
  // on a new plan and cannot be used to sort sessions from different plans.
  const recentRecords = records.filter(r => r.status === 'completed' && overallScore(r) != null).slice(0, 5);
  const recentAverage = averageScore(recentRecords.map(overallScore));
  const streak = studyStreak(records);

  return (
    <div className="border border-slate-100 rounded-xl overflow-hidden hover:border-slate-200 transition-colors">
      <button className="w-full text-left p-4 flex flex-wrap items-center justify-between bg-white hover:bg-slate-50 transition-colors"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-violet-400 to-indigo-500 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
            {email[0]?.toUpperCase()}
          </div>
          <div className="min-w-0 break-words">
            <p className="text-sm font-semibold text-slate-800">{email}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              {activePlan && <span className="text-xs text-slate-500">📘 {activePlan.program_name}</span>}
              <span className="text-xs text-emerald-600 font-medium">✅ {t("teacher.days", { count: completedDays })}</span>
              {streak > 1 && <span className="text-xs text-orange-500 font-medium">🔥 {t("teacher.streak", { count: streak })}</span>}
              {recentAverage != null && <AccuracyPill value={recentAverage} label={t("teacher.average")} />}
            </div>
          </div>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {expanded && (
        <div className="bg-slate-50 border-t border-slate-100 p-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t("teacher.learningPlans")}</p>
            <div className="space-y-2">
              {plans.length === 0 ? <p className="text-xs text-slate-400">{t("teacher.noPlans")}</p> : plans.map(plan => (
                <div key={plan.id} className="bg-white rounded-lg border border-slate-100 p-3">
                  <div className="flex flex-wrap items-center justify-between">
                    <p className="text-sm font-medium text-slate-700">{plan.program_name}</p>
                    <Badge className={plan.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}>
                      {t(`status.${plan.status}`)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-400">
                    <span>{t("common.day", { day: plan.current_day })} / {plan.total_duration}</span>
                    <span>🎯 {plan.minimum_goal}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {recentRecords.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">{t("teacher.recentSessions")}</p>
              <div className="space-y-1.5">
                {recentRecords.map(rec => (
                  <div key={rec.id} className="bg-white rounded-lg border border-slate-100 p-2.5 flex flex-wrap items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-400">{t("common.day", { day: rec.day_number })}</span>
                      <span className="text-xs text-slate-500">{rec.date}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <AccuracyPill value={rec.basic_accuracy} label="B" />
                      {rec.advanced_accuracy != null && <AccuracyPill value={rec.advanced_accuracy} label="A" />}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ClassCodeBanner({ classroom }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(classroom.class_code);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-4 mb-6 flex items-center gap-4 flex-wrap">
      <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center flex-shrink-0">
        <Hash className="w-5 h-5 text-blue-600" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-bold text-slate-700">{classroom.class_name}</p>
        <p className="text-xs text-slate-500">{t("teacher.shareCode")}</p>
      </div>
      <div className="flex items-center gap-2 bg-white border border-blue-200 rounded-xl px-4 py-2">
        <span className="font-mono text-xl font-bold text-blue-700 select-all tracking-widest">{classroom.class_code}</span>
        <button aria-label={t("teacher.copy")} onClick={copy} className="ml-2 text-slate-400 hover:text-blue-600 transition-colors">
          {copied ? <CheckCircle className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>
      {copyFailed && <p role="alert" className="text-sm text-amber-900">{t("teacher.manualCopy")}</p>}
      {copied && <span role="status" className="text-sm text-emerald-900">{t("teacher.copied")}</span>}
    </div>
  );
}

export default function TeacherDashboard() {
  const [activeTab, setActiveTab] = useState("students");
  const [filterPlan, setFilterPlan] = useState("");
  const { user: currentUser } = useAuth();
  const { t } = useLanguage();
  const isAdmin = currentUser?.role === "admin";
  const canViewTeacherDashboard = currentUser?.app_role === "teacher" || isAdmin;

  const teacherId = currentUser?.id;
  const overview = useQuery({
    queryKey: ["class-overview", teacherId],
    queryFn: async () => {
      const [room] = await base44.entities.Classroom.filter({ teacher_id: teacherId });
      if (!room) return null;
      const members = room.members || [];
      const progress = await base44.operations.getClassroomProgress(members.map((m) => m.student_id));
      return { room, ...progress };
    },
    enabled: Boolean(canViewTeacherDashboard && teacherId),
    refetchOnWindowFocus: true,
  });
  const isLoading = overview.isLoading;
  const classroom = overview.data?.room;
  if (overview.isError) return (
    <div className="p-8 text-center">
      <p role="alert">{t("teacher.loadFailed")}</p>
      <button onClick={() => overview.refetch()} className="mt-3 rounded-lg border px-4 py-2">{t("auth.retry")}</button>
    </div>
  );
  if (!canViewTeacherDashboard) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm text-center bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-slate-800">{t("access.teacherRequired")}</h1>
          <p className="text-sm text-slate-500 mt-2">
            {t("access.teacherDescription")}
          </p>
        </div>
      </div>
    );
  }

  const myPlans = overview.data?.plans ?? [];
  const myRecords = overview.data?.records ?? [];
  const studentMap = new Map();
  for (const member of classroom?.members || []) {
    studentMap.set(member.student_id, { id: member.student_id, email: member.student_email, plans: [], records: [] });
  }
  for (const plan of myPlans) studentMap.get(plan.owner_id)?.plans.push(plan);
  for (const record of myRecords) studentMap.get(record.owner_id)?.records.push(record);

  const students = Array.from(studentMap.values());
  const filtered = filterPlan
    ? students.filter(s => s.plans.some(p => p.program_name.toLowerCase().includes(filterPlan.toLowerCase())))
    : students;

  const totalCompleted = myRecords.filter(r => r.status === 'completed').length;
  const avgOverall = averageScore(myRecords.filter(r => r.status === 'completed').map(overallScore));

  const tabs = [
    { id: "students", label: t("teacher.myStudents"), icon: Users },
    ...(isAdmin ? [{ id: "admin", label: t("teacher.adminPanel"), icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-violet-600" /> {t("teacher.title")}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{t("teacher.subtitle")}</p>
        </div>

        <button className="mb-4 rounded-xl border bg-white px-4 py-2 text-sm font-semibold" disabled={overview.isFetching} onClick={() => overview.refetch()}>
          {t(overview.isFetching ? "common.loading" : "teacher.refresh")}
        </button>
        {classroom && currentUser.app_role === "teacher" && <div className="mb-5 flex flex-wrap items-center gap-3">
          <Link to="/Assignments?new=1" className="rounded-xl bg-[#104c3d] px-4 py-3 text-sm font-bold text-white hover:bg-emerald-950">
            {t("assign.new")}
          </Link>
          <Link to="/Assignments" className="px-2 py-2 text-sm font-semibold text-emerald-900 underline">{t("assign.back")}</Link>
        </div>}
        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === t.id ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-800"
              }`}>
              <t.icon className="w-4 h-4" />{t.label}
            </button>
          ))}
        </div>

        {activeTab === "students" && (
          <>
            {/* Class Code Banner */}
            {classroom && <ClassCodeBanner classroom={classroom} />}
            {!classroom && !isLoading && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-6 text-sm text-amber-700">
                ⚠️ {t("teacher.noClassroom")}
              </div>
            )}

            {/* Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              {[
                { label: t("teacher.students"), value: students.length, icon: Users, color: "text-violet-600", bg: "bg-violet-50" },
                { label: t("teacher.activePlans"), value: myPlans.filter(p => p.status === 'active').length, icon: BookOpen, color: "text-blue-600", bg: "bg-blue-50" },
                { label: t("teacher.daysCompleted"), value: totalCompleted, icon: Trophy, color: "text-emerald-600", bg: "bg-emerald-50" },
                { label: t("teacher.averageAccuracy"), value: avgOverall != null ? `${avgOverall}%` : "—", icon: BarChart3, color: "text-amber-600", bg: "bg-amber-50" },
              ].map((stat, i) => (
                <Card key={i} className="border-0 shadow-sm">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className={`w-10 h-10 ${stat.bg} rounded-xl flex items-center justify-center flex-shrink-0`}>
                      <stat.icon className={`w-5 h-5 ${stat.color}`} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">{stat.label}</p>
                      <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="mb-4">
              <input type="text" aria-label={t("teacher.filterProgram")} placeholder={t("teacher.filterProgram")}
                value={filterPlan} onChange={e => setFilterPlan(e.target.value)}
                className="w-full h-10 px-4 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-slate-400">{t("teacher.loadingData")}</div>
            ) : !classroom ? (
              <div className="py-12 text-center">
                <Hash className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                <p className="text-slate-400">{t("teacher.createClassTracking")}</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center">
                <Users className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                <p className="text-slate-400 font-medium">{t("teacher.noStudents")}</p>
                <p className="text-xs text-slate-300 mt-1">{t("teacher.shareCodeJoin", { code: classroom.class_code })}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((student) => (
                  <StudentCard key={student.id} email={student.email} plans={student.plans} records={student.records} />
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === "admin" && isAdmin && (
          <AdminPanelEmbed />
        )}
      </div>
    </div>
  );
}

// Inline Admin Panel for teachers
function AdminPanelEmbed() {
  const { t } = useLanguage();
  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['all-plans-admin'],
    queryFn: () => base44.entities.LearningPlan.list('-created_date', 200),
  });
  const { data: records = [] } = useQuery({
    queryKey: ['all-records-admin'],
    queryFn: () => base44.entities.CheckInRecord.list('-created_date', 500),
  });
  const { data: classrooms = [] } = useQuery({
    queryKey: ['all-classrooms-admin'],
    queryFn: () => base44.entities.Classroom.list('-created_date', 100),
  });

  const userMap = {};
  plans.forEach(plan => {
    const u = plan.created_by || "unknown";
    if (!userMap[u]) userMap[u] = { email: u, plans: [], totalDays: 0 };
    userMap[u].plans.push(plan);
  });
  records.forEach(rec => {
    if (rec.created_by && userMap[rec.created_by] && rec.status === 'completed') {
      userMap[rec.created_by].totalDays++;
    }
  });
  const users = Object.values(userMap).sort((a, b) => b.plans.length - a.plans.length);

  const [copied, setCopied] = React.useState({});
  const copyId = (id) => {
    navigator.clipboard.writeText(id);
    setCopied(p => ({ ...p, [id]: true }));
    setTimeout(() => setCopied(p => ({ ...p, [id]: false })), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {[
          { label: t("admin.totalUsers"), value: users.length, color: "text-blue-600", bg: "bg-blue-50" },
          { label: t("admin.learningPlans"), value: plans.length, color: "text-violet-600", bg: "bg-violet-50" },
          { label: t("admin.classrooms"), value: classrooms.length, color: "text-emerald-600", bg: "bg-emerald-50" },
        ].map((s, i) => (
          <Card key={i} className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-xs text-slate-400">{s.label}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Classrooms */}
      <div>
        <h3 className="text-sm font-bold text-slate-600 mb-3 uppercase tracking-wide">{t("admin.allClassrooms")}</h3>
        <div className="space-y-2">
          {classrooms.map(c => (
            <div key={c.id} className="bg-white border border-slate-100 rounded-xl p-3 flex flex-wrap items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-700">{c.class_name}</p>
                <p className="text-xs text-slate-400">{c.teacher_email} · {t("admin.studentCount", { count: (c.student_emails || []).length })}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-blue-600">{c.class_code}</span>
                <button onClick={() => copyId(c.class_code)} className="text-slate-300 hover:text-slate-600">
                  {copied[c.class_code] ? <CheckCircle className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          ))}
          {!classrooms.length && <p className="text-sm text-slate-400">{t("admin.noClassrooms")}</p>}
        </div>
      </div>

      {/* All users */}
      <div>
        <h3 className="text-sm font-bold text-slate-600 mb-3 uppercase tracking-wide">{t("admin.allUsersPlans")}</h3>
        {isLoading ? (
          <p className="text-slate-400 text-sm">{t("common.loading")}</p>
        ) : (
          <div className="space-y-2">
            {users.map((u, i) => (
              <div key={i} className="bg-white border border-slate-100 rounded-xl p-3">
                <div className="flex flex-wrap items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center text-xs font-bold text-slate-600">
                      {u.email[0]?.toUpperCase()}
                    </div>
                    <p className="text-sm font-medium text-slate-700 truncate">{u.email}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{t("admin.planCount", { count: u.plans.length })}</span>
                    <span className="text-emerald-600 font-medium">{t("teacher.days", { count: u.totalDays })}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
