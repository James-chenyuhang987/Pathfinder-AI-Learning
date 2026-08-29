import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { BookOpen, Loader2, GraduationCap, Users, Copy, CheckCircle, Hash, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/AuthContext";

function generateClassCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export default function AuthGuard({ children }) {
  const [status, setStatus] = useState("checking"); // checking | authed | guest | role | teacher_setup | student_code
  const [saving, setSaving] = useState(false);
  const [className, setClassName] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [setupError, setSetupError] = useState("");
  const [copied, setCopied] = useState(false);
  const [generatedCode, setGeneratedCode] = useState(generateClassCode());
  const [email, setEmail] = useState("");
  const [signInSent, setSignInSent] = useState(false);
  const [signInError, setSignInError] = useState("");
  const {
    user,
    isAuthenticated,
    isLoadingAuth,
    signInWithMagicLink,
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
      setSetupError(error.message || "Could not create the class. Please retry.");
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
      setCodeError(error.message || "Could not finish setup. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignIn = async () => {
    if (!email.trim() || saving) return;
    setSaving(true);
    setSignInError("");
    try {
      await signInWithMagicLink(email.trim());
      setSignInSent(true);
    } catch (error) {
      console.error("Failed to send sign-in link:", error);
      setSignInError(error.message || "Could not send the sign-in link. Please retry.");
    } finally {
      setSaving(false);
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
        <div className="bg-white rounded-2xl shadow-xl p-10 max-w-sm w-full text-center">
          <div className="w-14 h-14 bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-md">
            <BookOpen className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 mb-1">LearnAgent</h1>
          <p className="text-slate-500 text-sm mb-3">AI-powered Socratic learning platform</p>
          <div className="flex flex-col gap-2 mb-6 text-left text-xs bg-slate-50 rounded-xl p-4 border border-slate-100">
            <p className="font-semibold text-slate-600 mb-1">Two ways to use this app:</p>
            <div className="flex items-start gap-2">
              <GraduationCap className="w-4 h-4 text-violet-500 mt-0.5 flex-shrink-0" />
              <p className="text-slate-500"><strong className="text-slate-700">Student</strong> — daily missions, XP, Socratic AI guide</p>
            </div>
            <div className="flex items-start gap-2 mt-1">
              <Users className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
              <p className="text-slate-500"><strong className="text-slate-700">Teacher</strong> — create a class, share a code, monitor your students</p>
            </div>
          </div>
          {signInSent ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
              Check your email for a secure sign-in link.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Mail className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setSignInError("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void handleSignIn();
                  }}
                  placeholder="you@example.com"
                  className="h-11 pl-10"
                />
              </div>
              {signInError && <p className="text-left text-xs text-red-500">{signInError}</p>}
              <Button
                onClick={handleSignIn}
                disabled={!email.trim() || saving}
                className="w-full bg-slate-800 hover:bg-slate-700 text-white h-11 font-semibold"
              >
                {saving
                  ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending link…</>
                  : "Email Me a Sign-In Link"}
              </Button>
            </div>
          )}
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
            <h2 className="text-xl font-bold text-slate-800">Welcome, {user?.full_name || user?.email}!</h2>
            <p className="text-slate-500 text-sm mt-1">How will you use LearnAgent?</p>
          </div>
          <div className="space-y-3">
            <button onClick={() => handleSelectRole("student")} disabled={saving}
              className="w-full text-left p-4 border-2 border-slate-100 hover:border-violet-300 hover:bg-violet-50 rounded-xl transition-all group">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-violet-100 group-hover:bg-violet-200 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors">
                  <GraduationCap className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="font-bold text-slate-800">I'm a Student</p>
                  <p className="text-xs text-slate-500 mt-0.5">Daily missions, XP, Socratic AI guide</p>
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
                  <p className="font-bold text-slate-800">I'm a Teacher</p>
                  <p className="text-xs text-slate-500 mt-0.5">Create a class & monitor student progress</p>
                </div>
              </div>
            </button>
          </div>
          {saving && (
            <div className="mt-4 flex items-center justify-center gap-2 text-slate-400 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Setting up your account...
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
            <h2 className="text-xl font-bold text-slate-800">Create Your Class</h2>
            <p className="text-slate-500 text-sm mt-1">Your students will use the class code to join</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Class Name</label>
              <Input
                value={className}
                onChange={e => setClassName(e.target.value)}
                placeholder="e.g. AP Economics Period 3"
                className="h-11"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Your Class Code</label>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <Hash className="w-5 h-5 text-blue-500 flex-shrink-0" />
                <span className="font-mono text-2xl font-bold text-slate-800 tracking-widest flex-1">{generatedCode}</span>
                <button onClick={copyCode} className="text-slate-400 hover:text-slate-700 transition-colors">
                  {copied ? <CheckCircle className="w-5 h-5 text-emerald-500" /> : <Copy className="w-5 h-5" />}
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">Share this code with your students so they can join your class</p>
            </div>
            {setupError && <p className="text-xs text-red-500">{setupError}</p>}

            <Button
              onClick={handleTeacherSetup}
              disabled={!className.trim() || saving}
              className="w-full bg-blue-600 hover:bg-blue-700 h-11 font-semibold"
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Creating class…</> : "Create Class & Continue"}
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
            <h2 className="text-xl font-bold text-slate-800">Join a Class</h2>
            <p className="text-slate-500 text-sm mt-1">Enter your teacher's class code to connect</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Class Code (optional)</label>
              <Input
                value={codeInput}
                onChange={e => { setCodeInput(e.target.value.toUpperCase()); setCodeError(""); }}
                placeholder="e.g. ABC123"
                className="h-11 font-mono text-center text-xl tracking-widest uppercase"
                maxLength={6}
              />
              {codeError && <p className="text-xs text-red-500 mt-1.5">{codeError}</p>}
              <p className="text-xs text-slate-400 mt-1.5">Don't have one? You can still use the app and join a class later.</p>
            </div>

            <Button
              onClick={() => handleStudentJoin(false)}
              disabled={saving || !codeInput.trim()}
              className="w-full bg-violet-600 hover:bg-violet-700 h-11 font-semibold"
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Joining…</> : "Join Class & Continue"}
            </Button>

            <button
              onClick={() => handleStudentJoin(true)}
              disabled={saving}
              className="w-full text-sm text-slate-400 hover:text-slate-600 transition-colors py-1"
            >
              Skip — I'll join a class later
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}