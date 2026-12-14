import React, { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Bot, ThumbsUp, Send, Loader2, Zap, MessageCircle } from "lucide-react";
import MarkdownContent from "@/components/ui/markdown-content";
import { useLanguage } from "@/lib/LanguageContext";
import { navigateToPage } from "@/utils";

function Comment({ comment, user, onUpvote }) {
  const { formatRelativeTime, t } = useLanguage();
  const hasUpvoted = Array.isArray(comment.upvoted_by) && user?.email && comment.upvoted_by.includes(user.email);
  return (
    <div className={`flex gap-3 ${comment.is_ai
      ? "bg-violet-900/20 border border-violet-500/20 rounded-2xl p-4"
      : "py-3 border-b border-slate-700/30 last:border-0"}`}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-sm font-bold ${
        comment.is_ai ? "bg-violet-600" : "bg-slate-700 text-slate-300"
      }`}>
        {comment.is_ai ? <Bot className="w-4 h-4 text-white" /> : (comment.author_name || "?")[0].toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          {comment.is_ai ? (
            <span className="text-sm font-semibold text-white">{t("forum.aiName")}</span>
          ) : (
            <button
              type="button"
              onClick={() => navigateToPage("PublicProfile", new URLSearchParams({ user: comment.owner_id }))}
              className="text-sm font-semibold text-white transition-colors hover:text-violet-300"
            >
              {comment.author_name || t("forum.anonymous")}
            </button>
          )}
          {comment.is_ai && (
            <span className="text-xs bg-violet-500/20 text-violet-300 px-2 py-0.5 rounded-full">{t("forum.aiGuide")}</span>
          )}
          <span className="text-xs text-slate-400 ml-auto">
            {formatRelativeTime(comment.created_date)}
          </span>
        </div>
        <div className="text-slate-300 text-sm leading-relaxed prose prose-invert prose-sm max-w-none">
          <MarkdownContent>{comment.content}</MarkdownContent>
        </div>
        <button
          onClick={() => onUpvote(comment)}
          className={`mt-2 flex items-center gap-1.5 text-xs transition-colors ${
            hasUpvoted ? "text-violet-400" : "text-slate-500 hover:text-slate-300"
          }`}
        >
          <ThumbsUp className="w-3.5 h-3.5" />{comment.upvotes || 0}
        </button>
      </div>
    </div>
  );
}

export default function PostDetail({ postId, user, onBack }) {
  const { t } = useLanguage();
  const [newComment, setNewComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [aiResponding, setAiResponding] = useState(false);
  const [actionError, setActionError] = useState("");
  const bottomRef = useRef(null);
  const scrollToReply = useRef(false);
  const qc = useQueryClient();

  const { data: post, isLoading: postLoading, isError: postError, refetch: reloadPost } = useQuery({
    queryKey: ["forum_post", postId],
    queryFn: async () => {
      const res = await base44.entities.ForumPost.filter({ id: postId });
      return res[0] || null;
    },
  });

  const { data: comments = [], isError: commentsError, refetch: reloadComments } = useQuery({
    queryKey: ["forum_comments", postId],
    queryFn: () => base44.entities.ForumComment.filter({ post_id: postId }, "created_date", 100),
  });

  const handleUpvotePost = async () => {
    if (!user || !post) return;
    const upvoted_by = Array.isArray(post.upvoted_by) ? post.upvoted_by : [];
    if (upvoted_by.includes(user.email)) return;
    setActionError("");
    try {
      await base44.operations.upvoteForumPost(postId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["forum_post", postId] }),
        qc.invalidateQueries({ queryKey: ["forum_posts_approved"] }),
      ]);
    } catch (upvoteError) {
      console.error("Failed to upvote forum post:", upvoteError);
      setActionError(t("forum.upvoteFailed"));
    }
  };

  const handleUpvoteComment = async (comment) => {
    if (!user) return;
    const upvoted_by = Array.isArray(comment.upvoted_by) ? comment.upvoted_by : [];
    if (upvoted_by.includes(user.email)) return;
    setActionError("");
    try {
      await base44.operations.upvoteForumComment(comment.id);
      await qc.invalidateQueries({ queryKey: ["forum_comments", postId] });
    } catch (upvoteError) {
      console.error("Failed to upvote forum comment:", upvoteError);
      setActionError(t("forum.upvoteFailed"));
    }
  };

  const handleSubmit = async () => {
    if (!newComment.trim() || submitting) return;
    setSubmitting(true);
    setActionError("");
    const text = newComment;
    setNewComment("");

    try {
      await base44.entities.ForumComment.create({
        post_id: postId,
        content: text,
        author_email: user?.email || "anonymous",
        author_name: user?.full_name || user?.email?.split("@")[0] || "Anonymous",
        is_ai: false,
        upvotes: 0,
        upvoted_by: [],
      });
      scrollToReply.current = true;
      await qc.invalidateQueries({ queryKey: ["forum_comments", postId] });
    } catch (submissionError) {
      console.error("Failed to submit forum comment:", submissionError);
      setNewComment(text);
      setActionError(t("forum.replyFailed"));
      return;
    } finally {
      setSubmitting(false);
    }

  };

  const requestGuide = async () => {
    if (aiResponding || !post) return;
    setAiResponding(true);
    setActionError("");
    try {
      await base44.operations.createForumReply(postId);
      scrollToReply.current = true;
      await qc.invalidateQueries({ queryKey: ["forum_comments", postId] });
    } catch {
      setActionError(t("forum.aiReplyFailed"));
    } finally {
      setAiResponding(false);
    }
  };

  useEffect(() => {
    if (!scrollToReply.current || aiResponding || submitting) return;
    scrollToReply.current = false;
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [comments.length, aiResponding, submitting]);

  if (postError || (!postLoading && !post)) return (
    <div className="min-h-[60vh] space-y-4 p-8 text-center">
      <p role="alert">{t("forum.unavailable")}</p>
      <button className="rounded-lg border px-4 py-2" onClick={onBack}>{t("forum.back")}</button>
      <button className="ml-3 rounded-lg border px-4 py-2" onClick={() => reloadPost()}>{t("auth.retry")}</button>
    </div>
  );

  if (postLoading) return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
    </div>
  );

  const hasUpvoted = Array.isArray(post.upvoted_by) && user?.email && post.upvoted_by.includes(user.email);
  const tags = Array.isArray(post.tags) ? post.tags : [];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
      <div className="max-w-3xl mx-auto px-4 py-6">
        <button onClick={onBack} className="flex items-center gap-2 text-slate-400 hover:text-white mb-6 transition-colors">
          <ArrowLeft className="w-4 h-4" /><span className="text-sm">{t("forum.back")}</span>
        </button>

        {/* Post */}
        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-4 sm:p-6 mb-6 [overflow-wrap:anywhere]">
          <div className="flex flex-col-reverse items-start justify-between gap-3 sm:flex-row sm:gap-4 mb-4">
            <h1 className="text-xl font-bold text-white leading-snug flex-1">{post.title}</h1>
            {(post.xp_awarded || 0) > 0 && (
              <div className="flex items-center gap-1 bg-amber-500/10 border border-amber-500/20 rounded-full px-3 py-1 shrink-0">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-sm text-amber-400 font-bold">+{post.xp_awarded} EXP</span>
              </div>
            )}
          </div>

          <div className="text-slate-300 leading-relaxed mb-4 prose prose-invert prose-sm max-w-none">
            <MarkdownContent>{post.content}</MarkdownContent>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-4">
              {tags.map(tag => (
                <span key={tag} className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded-full">#{tag}</span>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-700/50">
            <button
              type="button"
              onClick={() => navigateToPage("PublicProfile", new URLSearchParams({ user: post.owner_id }))}
              className="text-sm text-slate-400 transition-colors hover:text-violet-300"
            >
              {post.author_name || t("forum.anonymous")}
            </button>
            <button
              aria-label={t("forum.vote")} onClick={handleUpvotePost}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all text-sm ${
                hasUpvoted
                  ? "bg-violet-500/20 text-violet-400 border border-violet-500/30"
                  : "bg-slate-700 text-slate-400 hover:bg-slate-600 hover:text-white"
              }`}
            >
              <ThumbsUp className="w-4 h-4" />{post.upvotes || 0}
            </button>
          </div>
        </div>

        {/* Comments */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-slate-400 mb-4 flex items-center gap-2">
            <MessageCircle className="w-4 h-4" />{t("forum.discussion", { count: comments.length })}
          </h3>
          <div className="space-y-1 [overflow-wrap:anywhere]">
            {commentsError && (
              <div role="alert" className="my-4 flex items-center justify-between gap-3 text-sm text-rose-200">
                {t("forum.commentsUnavailable")}
                <button onClick={() => reloadComments()} className="underline">{t("auth.retry")}</button>
              </div>
            )}
            {comments.map(c => (
              <Comment key={c.id} comment={c} user={user} onUpvote={handleUpvoteComment} />
            ))}
          </div>
          {aiResponding && (
            <div className="flex gap-3 bg-violet-900/20 border border-violet-500/20 rounded-2xl p-4 mt-2">
              <div className="w-8 h-8 bg-violet-600 rounded-lg flex items-center justify-center">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="flex items-center gap-2 text-violet-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">{t("forum.aiThinking")}</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} className="scroll-mb-4" />
        </div>

        {/* Input */}
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-4">
          {actionError && (
            <div role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-sm text-red-300">
              {actionError}
            </div>
          )}
          <Textarea
            value={newComment}
            onChange={e => setNewComment(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); void handleSubmit(); } }}
            disabled={submitting}
            aria-label={t("forum.replyPlaceholder")} placeholder={t("forum.replyPlaceholder")}
            rows={3}
            className="bg-slate-700/50 border-slate-600 text-white placeholder:text-slate-300 focus:border-violet-500 resize-none mb-3"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={aiResponding || submitting} onClick={requestGuide}
              className="bg-slate-800 text-white hover:bg-slate-700 hover:text-white">
              <Bot className="mr-2 h-4 w-4" />{t("forum.inviteGuide")}
            </Button>
            <Button onClick={handleSubmit} disabled={!newComment.trim() || submitting}
              className="bg-violet-600 hover:bg-violet-700">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span className="ml-2">{t("forum.reply")}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
