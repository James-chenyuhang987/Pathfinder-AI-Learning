import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenCheck,
  Check,
  Coins,
  MessageSquareText,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import {
  AVATAR_FRAME_PRESENTATIONS,
  FramedAvatar,
} from "@/components/rewards/FramedAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

const SHOP_QUERY_KEY = ["avatar-shop"];

function getInitials(user) {
  return (user?.full_name || user?.email || "P")
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function RewardShop() {
  const { user, refreshUser } = useAuth();
  const { formatRelativeTime, t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [workingFrameId, setWorkingFrameId] = useState(null);
  const shopQueryKey = [...SHOP_QUERY_KEY, user?.id];

  const {
    data = { frames: [], ownedFrames: [], transactions: [] },
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: shopQueryKey,
    queryFn: () => base44.operations.getAvatarShopData(),
    enabled: Boolean(user?.id),
  });

  const ownedFrameIds = new Set(data.ownedFrames.map((item) => item.frame_id));
  const activeFrameId = user?.active_avatar_frame_id || null;
  const xpBalance = user?.xp_balance || 0;
  const initials = getInitials(user);

  const refreshShop = async () => {
    await Promise.all([
      refreshUser(),
      queryClient.invalidateQueries({ queryKey: shopQueryKey }),
    ]);
  };

  const purchaseFrame = async (frame) => {
    setWorkingFrameId(frame.id);
    try {
      await base44.operations.purchaseAvatarFrame(frame.id);
      await refreshShop();
      toast({
        title: t("shop.purchaseSuccess", {
          frame: t(AVATAR_FRAME_PRESENTATIONS[frame.id]?.nameKey),
        }),
        description: t("shop.purchaseSuccessDescription"),
      });
    } catch (error) {
      console.error("Could not redeem avatar frame.", error);
      const insufficient = String(error.message).toLowerCase().includes("not enough");
      toast({
        title: insufficient ? t("shop.notEnoughExp") : t("shop.purchaseFailed"),
        description: insufficient
          ? t("shop.notEnoughExpDescription")
          : error.message || t("common.error"),
        variant: "destructive",
      });
    } finally {
      setWorkingFrameId(null);
    }
  };

  const equipFrame = async (frameId) => {
    setWorkingFrameId(frameId || "none");
    try {
      await base44.operations.equipAvatarFrame(frameId);
      await refreshShop();
      toast({ title: frameId ? t("shop.equipped") : t("shop.removed") });
    } catch (error) {
      console.error("Could not equip avatar frame.", error);
      toast({
        title: t("shop.equipFailed"),
        description: error.message || t("common.error"),
        variant: "destructive",
      });
    } finally {
      setWorkingFrameId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <section className="overflow-hidden bg-slate-950 text-white">
        <div className="relative mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
          <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-400/10 px-3 py-1 text-xs font-semibold text-violet-200">
                <ShoppingBag className="h-3.5 w-3.5" />
                {t("shop.badge")}
              </div>
              <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
                {t("shop.title")}
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300 md:text-base">
                {t("shop.subtitle")}
              </p>
            </div>
            <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
              <FramedAvatar
                frameId={activeFrameId}
                initials={initials}
                size="md"
              />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  {t("shop.availableBalance")}
                </p>
                <p className="mt-0.5 flex items-center gap-2 text-2xl font-black text-amber-300">
                  <Coins className="h-5 w-5" />
                  {xpBalance.toLocaleString()} EXP
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-8">
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="border-0 shadow-sm">
            <CardContent className="flex gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <BookOpenCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-semibold text-slate-800">{t("shop.earnByLearning")}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {t("shop.earnByLearningDescription")}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="flex gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <MessageSquareText className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-semibold text-slate-800">{t("shop.earnBySharing")}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  {t("shop.earnBySharingDescription")}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-800">{t("shop.framesTitle")}</h2>
              <p className="mt-1 text-sm text-slate-500">{t("shop.framesDescription")}</p>
            </div>
            {activeFrameId && (
              <Button
                variant="outline"
                size="sm"
                disabled={workingFrameId !== null}
                onClick={() => void equipFrame(null)}
              >
                {t("shop.removeFrame")}
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="h-80 animate-pulse rounded-2xl bg-slate-200" />
              ))}
            </div>
          ) : isError ? (
            <Card className="border-red-100 bg-red-50 shadow-none">
              <CardContent className="flex flex-col items-center p-8 text-center">
                <p className="font-semibold text-red-700">{t("shop.loadFailed")}</p>
                <Button className="mt-4" variant="outline" onClick={() => void refetch()}>
                  {t("dashboard.retry")}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.frames.map((frame) => {
                const presentation = AVATAR_FRAME_PRESENTATIONS[frame.id];
                const owned = ownedFrameIds.has(frame.id);
                const active = activeFrameId === frame.id;
                const affordable = xpBalance >= frame.price;
                const working = workingFrameId === frame.id;

                return (
                  <Card
                    key={frame.id}
                    className={`overflow-hidden border-0 shadow-sm transition ${
                      active ? "ring-2 ring-violet-500 ring-offset-2" : "hover:-translate-y-1 hover:shadow-lg"
                    }`}
                  >
                    <div className={`relative flex h-36 items-center justify-center bg-gradient-to-br ${presentation?.gradient || "from-slate-300 to-slate-500"}`}>
                      <div className="absolute inset-0 bg-white/15" />
                      <FramedAvatar
                        frameId={frame.id}
                        initials={initials}
                        size="xl"
                        className="relative shadow-2xl"
                      />
                      {active && (
                        <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-violet-700 shadow">
                          <Check className="h-3.5 w-3.5" />
                          {t("shop.inUse")}
                        </span>
                      )}
                    </div>
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-slate-800">
                            {presentation ? t(presentation.nameKey) : frame.id}
                          </h3>
                          <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">
                            {presentation ? t(presentation.descriptionKey) : ""}
                          </p>
                        </div>
                      </div>
                      <p className="mt-4 flex items-center gap-1.5 font-black text-amber-600">
                        <Coins className="h-4 w-4" />
                        {frame.price.toLocaleString()} EXP
                      </p>
                      <Button
                        className="mt-4 w-full"
                        variant={owned ? "outline" : "default"}
                        disabled={
                          workingFrameId !== null
                          || active
                          || (!owned && !affordable)
                        }
                        onClick={() => {
                          if (owned) {
                            void equipFrame(frame.id);
                          } else {
                            void purchaseFrame(frame);
                          }
                        }}
                      >
                        {working
                          ? t("common.saving")
                          : active
                            ? t("shop.inUse")
                            : owned
                              ? t("shop.equip")
                              : affordable
                                ? t("shop.redeem")
                                : t("shop.needMoreExp")}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-slate-800">
              <Sparkles className="h-5 w-5 text-violet-500" />
              {t("shop.activityTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.transactions.length ? (
              <div className="divide-y divide-slate-100">
                {data.transactions.map((transaction) => (
                  <div
                    key={transaction.id}
                    className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-700">
                        {t(`shop.transaction.${transaction.source_type}`)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {formatRelativeTime(transaction.created_at)}
                      </p>
                    </div>
                    <span className={`shrink-0 font-bold ${
                      transaction.amount > 0 ? "text-emerald-600" : "text-slate-600"
                    }`}>
                      {transaction.amount > 0 ? "+" : ""}
                      {transaction.amount.toLocaleString()} EXP
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-slate-400">
                {t("shop.noActivity")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
