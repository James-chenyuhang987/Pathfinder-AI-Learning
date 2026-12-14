import React from "react";
import { Crown, Flame, Sparkles, Star } from "lucide-react";
import { cn } from "@/lib/utils";

export const AVATAR_FRAME_PRESENTATIONS = {
  ember: {
    nameKey: "shop.frame.ember.name",
    descriptionKey: "shop.frame.ember.description",
    gradient: "from-orange-400 via-rose-500 to-red-600",
    glow: "shadow-orange-400/40",
    Icon: Flame,
  },
  aurora: {
    nameKey: "shop.frame.aurora.name",
    descriptionKey: "shop.frame.aurora.description",
    gradient: "from-emerald-400 via-cyan-400 to-violet-500",
    glow: "shadow-cyan-400/40",
    Icon: Sparkles,
  },
  scholar: {
    nameKey: "shop.frame.scholar.name",
    descriptionKey: "shop.frame.scholar.description",
    gradient: "from-amber-300 via-yellow-500 to-orange-500",
    glow: "shadow-amber-400/40",
    Icon: Crown,
  },
  constellation: {
    nameKey: "shop.frame.constellation.name",
    descriptionKey: "shop.frame.constellation.description",
    gradient: "from-indigo-500 via-violet-500 to-fuchsia-500",
    glow: "shadow-violet-500/50",
    Icon: Star,
  },
};

const SIZE_CLASSES = {
  sm: {
    wrapper: "h-10 w-10 rounded-xl p-0.5",
    inner: "rounded-[10px] text-xs",
    badge: "-right-1 -top-1 h-4 w-4",
    icon: "h-2.5 w-2.5",
  },
  md: {
    wrapper: "h-14 w-14 rounded-2xl p-0.5",
    inner: "rounded-[14px] text-base",
    badge: "-right-1.5 -top-1.5 h-5 w-5",
    icon: "h-3 w-3",
  },
  lg: {
    wrapper: "h-20 w-20 rounded-[22px] p-1",
    inner: "rounded-[17px] text-2xl",
    badge: "-right-2 -top-2 h-7 w-7",
    icon: "h-4 w-4",
  },
  xl: {
    wrapper: "h-28 w-28 rounded-[30px] p-1",
    inner: "rounded-[24px] text-3xl",
    badge: "-right-2 -top-2 h-8 w-8",
    icon: "h-4 w-4",
  },
};

export function FramedAvatar({
  frameId,
  initials,
  size = "lg",
  className = "",
  innerClassName = "",
}) {
  const presentation = AVATAR_FRAME_PRESENTATIONS[frameId];
  const sizeClasses = SIZE_CLASSES[size] || SIZE_CLASSES.lg;
  const Icon = presentation?.Icon;

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center bg-gradient-to-br",
        sizeClasses.wrapper,
        presentation
          ? `${presentation.gradient} shadow-lg ${presentation.glow}`
          : "from-white to-white",
        className,
      )}
    >
      <div
        className={cn(
          "flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-500 to-sky-500 font-bold text-white",
          sizeClasses.inner,
          innerClassName,
        )}
      >
        {initials}
      </div>
      {Icon && (
        <span
          className={cn(
            "absolute flex items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white shadow",
            sizeClasses.badge,
          )}
        >
          <Icon className={sizeClasses.icon} />
        </span>
      )}
    </div>
  );
}
