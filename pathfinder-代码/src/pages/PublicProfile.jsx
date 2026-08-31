import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Coins, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { FramedAvatar } from "@/components/rewards/FramedAvatar";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { navigateToPage } from "@/utils";

function initialsFor(profile) {
  return (profile?.full_name || "P")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function PublicProfile() {
  const [searchParams] = useSearchParams();
  const userId = searchParams.get("user");
  const { user } = useAuth();
  const { formatDate, t } = useLanguage();
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState("");

  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ["public-profile", userId],
    queryFn: () => base44.operations.getPublicProfile(userId),
    enabled: Boolean(userId),
  });

  const startChat = async () => {
    if (startingChat) return;
    setStartingChat(true);
    setChatError("");
    try {
      const threadId = await base44.operations.getOrCreateDirectThread(profile.id);
      navigateToPage("Messages", new URLSearchParams({ thread: threadId }));
    } catch (error) {
      console.error("Could not start direct message thread.", error);
      setChatError(t("messages.startFailed"));
      setStartingChat(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-violet-500" />
      </div>
    );
  }

  if (!userId || isError || !profile) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <h1 className="text-xl font-bold text-slate-800">{t("publicProfile.notFound")}</h1>
        <button
          type="button"
          className="mt-5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          onClick={() => navigateToPage("SocraticForum")}
        >
          {t("forum.back")}
        </button>
      </div>
    );
  }

  const role = profile.app_role === "teacher" ? "teacher" : "student";

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <button
          type="button"
          onClick={() => navigateToPage("SocraticForum")}
          className="mb-5 flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("forum.back")}
        </button>

        <div className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="h-28 bg-gradient-to-r from-slate-900 via-violet-950 to-slate-900" />
          <div className="px-6 pb-8">
            <FramedAvatar
              frameId={profile.active_avatar_frame_id}
              initials={initialsFor(profile)}
              size="xl"
              className="-mt-14 border-4 border-white"
              innerClassName=""
            />
            <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold text-slate-800">{profile.full_name}</h1>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <span className="flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-violet-700">
                    <ShieldCheck className="h-4 w-4" />
                    {t(`profile.${role}`)}
                  </span>
                  <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-amber-700">
                    <Coins className="h-4 w-4" />
                    {t("publicProfile.lifetimeExp", { xp: profile.xp_lifetime || 0 })}
                  </span>
                </div>
                <p className="mt-4 flex items-center gap-1.5 text-sm text-slate-500">
                  <CalendarDays className="h-4 w-4" />
                  {t("profile.memberSince")} {formatDate(profile.created_date)}
                </p>
                <p className="mt-2 text-xs text-slate-400">{t("publicProfile.privacy")}</p>
              </div>
              {profile.id !== user?.id && (
                <button
                  type="button"
                  onClick={startChat}
                  disabled={startingChat}
                  className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {startingChat ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MessageCircle className="h-4 w-4" />
                  )}
                  {t("messages.startChat")}
                </button>
              )}
            </div>
            {chatError && <p className="mt-4 text-sm text-red-600">{chatError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
