import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQueryClient } from "@tanstack/react-query";
import {
  parseModerationResponse,
} from "@/lib/llm-responses";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Bot, Zap, CheckCircle, XCircle, Loader2, Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/LanguageContext";
import { useAuth } from "@/lib/AuthContext";

export default function SubmitPost({ onSuccess }) {
  const { t } = useLanguage();
  const { refreshUser } = useAuth();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | examining | approved | rejected
  const [aiResult, setAiResult] = useState(null);
  const [error, setError] = useState("");
  const qc = useQueryClient();

  const examine = async () => {
    if (!title.trim() || !content.trim()) return;
    setPhase("examining");
    setError("");

    try {
      const response = await base44.operations.moderateForumPost(title, content);
      const result = parseModerationResponse(response.moderation);
      setAiResult(result);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["forum_posts_approved"] }),
        qc.invalidateQueries({ queryKey: ["forum_posts_mine"] }),
      ]);
      try {
        await refreshUser();
      } catch (profileError) {
        console.error("Post saved but the EXP balance could not be refreshed.", profileError);
      }
      setPhase(result.approved ? "approved" : "rejected");
    } catch (submissionError) {
      console.error("Failed to review or save forum post:", submissionError);
      setError(t("forum.reviewFailed"));
      setPhase("idle");
    }
  };

  if (phase === "approved") {
    const awardedXP = aiResult?.xp_reward ?? 0;
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="w-24 h-24 bg-emerald-500/10 border border-emerald-500/30 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-emerald-500/20">
          <CheckCircle className="w-12 h-12 text-emerald-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-3">{t("forum.questionApproved")}</h2>
        <p className="text-slate-400 mb-5 max-w-md mx-auto">{aiResult?.reason}</p>
        <div className="inline-flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-full px-5 py-2.5 mb-8">
          <Zap className="w-5 h-5 text-amber-400" />
          <span className="text-amber-400 font-bold text-lg">
            {awardedXP > 0
              ? t("forum.xpEarned", { xp: awardedXP })
              : t("forum.dailyRewardClaimed")}
          </span>
        </div>
        <div>
          <Button onClick={() => { setPhase("idle"); setTitle(""); setContent(""); onSuccess(); }}
            className="bg-violet-600 hover:bg-violet-700 px-8">
            {t("forum.viewFeed")}
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "rejected") {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="w-24 h-24 bg-red-500/10 border border-red-500/30 rounded-3xl flex items-center justify-center mx-auto mb-6">
          <XCircle className="w-12 h-12 text-red-400" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-3">{t("forum.notYet")}</h2>
        <p className="text-slate-300 mb-8 max-w-md mx-auto">{aiResult?.reason}</p>
        <Button onClick={() => setPhase("idle")} variant="outline" className="border-slate-600 text-slate-300 hover:bg-slate-700 px-8">
          {t("forum.revise")}
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* AI info banner */}
      <div className="bg-gradient-to-r from-violet-900/40 to-purple-900/40 border border-violet-500/20 rounded-2xl p-5 mb-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 bg-violet-600/30 rounded-xl flex items-center justify-center">
            <Bot className="w-5 h-5 text-violet-300" />
          </div>
          <div>
            <p className="font-bold text-white text-sm">{t("forum.examinationEngine")}</p>
            <p className="text-violet-300/70 text-xs">{t("forum.examinationSubtitle")}</p>
          </div>
        </div>
        <p className="text-slate-400 text-sm leading-relaxed">
          {t("forum.examinationDescription")}
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          {["forum.deepThinking", "forum.challengesAssumptions", "forum.promotesDiscussion", "forum.academicRelevance"].map((key) => (
            <span key={key} className="text-xs bg-violet-500/10 border border-violet-500/20 text-violet-300 px-2.5 py-1 rounded-full">{t(key)}</span>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="post-title" className="text-sm font-semibold text-slate-300 mb-2 block">{t("forum.questionLabel")}</label>
          <Input
            id="post-title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={t("forum.questionPlaceholder")}
            className="bg-slate-800/60 border-slate-600 text-white placeholder-slate-500 focus:border-violet-500 h-11"
          />
        </div>
        <div>
          <label htmlFor="post-content" className="text-sm font-semibold text-slate-300 mb-2 block">{t("forum.expandLabel")}</label>
          <Textarea
            id="post-content"
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder={t("forum.expandPlaceholder")}
            rows={6}
            className="bg-slate-800/60 border-slate-600 text-white placeholder-slate-500 focus:border-violet-500 resize-none"
          />
          <p className="text-xs text-slate-600 mt-1">{t("forum.characterHint", { count: content.length })}</p>
        </div>
        <Button
          onClick={examine}
          disabled={!title.trim() || !content.trim() || phase === "examining"}
          className="w-full bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 h-12 font-bold text-base shadow-lg shadow-violet-500/30 disabled:opacity-50"
        >
          {phase === "examining" ? (
            <><Loader2 className="w-4 h-4 animate-spin mr-2" />{t("forum.examining")}</>
          ) : (
            <><Sparkles className="w-4 h-4 mr-2" />{t("forum.submitReview")}</>
          )}
        </Button>
      </div>
    </div>
  );
}
