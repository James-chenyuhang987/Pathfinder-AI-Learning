import React, { useState, useEffect, useRef, useMemo } from "react";
import SkillMastery from "@/components/learning/SkillMastery";
import { planPlacement } from "@/lib/placement";
import { usePlanMistakes } from "@/hooks/use-plan-history";
import { Network, X, Info, BookOpen } from "lucide-react";
import { useActivePlan } from "@/hooks/use-active-plan";
import { useLanguage } from "@/lib/LanguageContext";

function getColor(count, t) {
  if (count >= 4) return { fill: "#ef4444", stroke: "#fca5a5", label: t("graph.frequentGap") };
  if (count >= 2) return { fill: "#f59e0b", stroke: "#fcd34d", label: t("graph.needsReview") };
  return { fill: "#3b82f6", stroke: "#60a5fa", label: t("graph.observedOnce") };
}

function computePositions(sorted, W, H) {
  if (!sorted.length) return [];
  const cx = W / 2, cy = H / 2;

  if (sorted.length === 1) return [{ ...sorted[0], x: cx, y: cy, r: 36 }];

  const innerCount = Math.min(Math.ceil(sorted.length * 0.35), 5);
  const result = [];

  sorted.forEach((n, i) => {
    const isInner = i < innerCount;
    const groupIndex = isInner ? i : i - innerCount;
    const groupLen = isInner ? innerCount : sorted.length - innerCount;
    const radius = isInner
      ? Math.min(W, H) * (sorted.length > 6 ? 0.17 : 0.2)
      : Math.min(W, H) * (sorted.length > 10 ? 0.38 : 0.32);
    const angle = (2 * Math.PI * groupIndex) / groupLen - Math.PI / 2;
    const nodeR = isInner
      ? Math.max(24, Math.min(44, 18 + n.count * 5))
      : Math.max(18, Math.min(34, 14 + n.count * 4));
    result.push({ ...n, x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle), r: nodeR });
  });

  return result;
}

export default function KnowledgeGraph() {
  const { t } = useLanguage();
  const [selectedLabel, setSelectedLabel] = useState(null);
  const [offset, setOffset] = useState(0);
  const [dims, setDims] = useState({ w: 800, h: 560 });
  const containerRef = useRef(null);

  const { data: plan, isLoading: planLoading, isError: planError, refetch: refreshPlan } = useActivePlan();

  const placement = plan && planPlacement(plan);
  const { data: errors = [], isLoading, isError, refetch } = usePlanMistakes(plan?.id, true);

  const nodes = useMemo(() => {
    const map = Object.create(null);
    errors.forEach(e => {
      const k = e.core_test_point || t("graph.uncategorized");
      if (!map[k]) map[k] = { label: k, count: 0, entries: [], dates: new Set() };
      map[k].count += (e.error_count || 1);
      map[k].entries.push(e);
      if (e.error_date) map[k].dates.add(e.error_date);
      else if (e.day_number != null) map[k].dates.add("day:" + e.day_number);
    });
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [errors, t]);

  const hasNodes = nodes.length > 0;
  useEffect(() => {
    const container = containerRef.current;
    if (!hasNodes || !container) return;
    const update = () => {
      const width = Math.max(240, container.clientWidth);
      const height = Math.max(300, Math.min(580, width * 0.92));
      setDims({ w: width, h: height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [hasNodes]);

  // Render a readable group at a time. Connecting every pair of topics
  // can produce thousands of overlapping SVG lines on long plans.
  const groupSize = dims.w < 500 ? 6 : 12;
  const pageCount = Math.max(1, Math.ceil(nodes.length / groupSize));
  const page = Math.min(Math.floor(offset / groupSize), pageCount - 1);
  const start = page * groupSize;
  const positioned = useMemo(() => computePositions(
    nodes.slice(start, start + groupSize), dims.w, dims.h,
  ), [nodes, dims, start, groupSize]);
  const selected = positioned.find((node) => node.label === selectedLabel);
  const changeGroup = (next) => {
    setSelectedLabel(null);
    setOffset(next * groupSize);
  };

  const edges = useMemo(() => {
    const result = [];
    for (let i = 0; i < positioned.length; i++) {
      for (let j = i + 1; j < positioned.length; j++) {
        for (const date of positioned[i].dates) {
          if (positioned[j].dates.has(date)) {
            result.push([i, j]);
            break;
          }
        }
      }
    }
    return result;
  }, [positioned]);

  const stats = useMemo(() => ({
    total: nodes.length,
    frequentGaps: nodes.filter(n => n.count >= 4).length,
    needsReview: nodes.filter(n => n.count >= 2 && n.count < 4).length,
    observedOnce: nodes.filter(n => n.count < 2).length,
  }), [nodes]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
      {/* Header */}
      <div className="border-b border-slate-700/50 bg-slate-900/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-cyan-500/30">
                <Network className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold">{t("graph.title")}</h1>
                <p className="text-xs text-slate-400">{t(placement ? "placement.mapped" : "graph.mapped", { count: stats.total })}</p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <div className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-slate-400">{t("graph.legendFrequent", { count: stats.frequentGaps })}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-3 h-3 rounded-full bg-amber-500" />
                <span className="text-slate-400">{t("graph.legendReview", { count: stats.needsReview })}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-3 h-3 rounded-full bg-blue-500" />
                <span className="text-slate-400">{t("graph.legendObserved", { count: stats.observedOnce })}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6">
        {placement && <SkillMastery key={plan.id} plan={plan} result={placement} />}
        {planError || isError ? (
          <div className="p-8 text-center text-white">
            <p role="alert">{t("learning.loadFailed")}</p>
            <button className="mt-3 rounded-lg border p-2" onClick={() => planError ? refreshPlan() : refetch()}>{t("auth.retry")}</button>
          </div>
        ) : planLoading || isLoading ? (
          <div className="flex flex-col items-center justify-center h-96 gap-3">
            <div className="w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-400 text-sm">{t("graph.building")}</p>
          </div>
        ) : nodes.length === 0 && placement ? null : nodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-96 gap-4 text-center">
            <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center">
              <Network className="w-8 h-8 text-slate-600" />
            </div>
            <p className="text-slate-400 font-medium">{t("graph.empty")}</p>
            <p className="text-slate-600 text-sm">{t("graph.emptyDescription")}</p>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-6 lg:flex-row">
            {/* SVG Graph */}
            <div
              ref={containerRef}
              className="w-full min-w-0 lg:flex-1 bg-slate-800/40 border border-slate-700/50 rounded-2xl overflow-hidden"
            >
              {pageCount > 1 && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-700 px-3 py-2 text-sm">
                  <button disabled={!page} className="min-h-10 px-2 disabled:opacity-40"
                    onClick={() => changeGroup(page - 1)}>{t("graph.previous")}</button>
                  <span role="status">{page + 1} / {pageCount}</span>
                  <button disabled={page + 1 === pageCount} className="min-h-10 px-2 disabled:opacity-40"
                    onClick={() => changeGroup(page + 1)}>{t("graph.next")}</button>
                </div>
              )}
              <svg width="100%" height={dims.h} viewBox={`0 0 ${dims.w} ${dims.h}`}>
                <defs>
                  <filter id="blur-glow">
                    <feGaussianBlur stdDeviation="8" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                  {positioned.map((n, i) => {
                    const c = getColor(n.count, t);
                    return (
                      <radialGradient key={i} id={`ng${i}`} cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor={c.fill} stopOpacity="0.35" />
                        <stop offset="100%" stopColor={c.fill} stopOpacity="0" />
                      </radialGradient>
                    );
                  })}
                </defs>

                {/* Edges */}
                {edges.map(([fi, ti], i) => {
                  const f = positioned[fi], t = positioned[ti];
                  if (!f || !t) return null;
                  return (
                    <line key={i}
                      x1={f.x} y1={f.y} x2={t.x} y2={t.y}
                      stroke="rgba(139,92,246,0.25)"
                      strokeWidth={1.5}
                    />
                  );
                })}

                {/* Nodes */}
                {positioned.map((n, i) => {
                  const c = getColor(n.count, t);
                  const isSelected = selected?.label === n.label;
                  const isDimmed = selected && !isSelected;
                  return (
                    <g key={n.label} tabIndex={0} role="button" aria-pressed={isSelected} aria-label={n.label}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedLabel(isSelected ? null : n.label);
                        }
                      }} onClick={() => setSelectedLabel(isSelected ? null : n.label)} className="cursor-pointer">
                      {/* Glow */}
                      <circle cx={n.x} cy={n.y} r={n.r + 18} fill={`url(#ng${i})`} />
                      {/* Node body */}
                      <circle
                        cx={n.x} cy={n.y} r={n.r}
                        fill={c.fill}
                        stroke={isSelected ? "#fff" : c.stroke}
                        strokeWidth={isSelected ? 3 : 1.5}
                        opacity={isDimmed ? 0.3 : 1}
                        className="transition-all duration-200"
                      />
                      {/* Count */}
                      <text x={n.x} y={n.y + 1}
                        textAnchor="middle" dominantBaseline="middle"
                        fill="white" fontSize={n.r > 28 ? 13 : 10} fontWeight="bold"
                        opacity={isDimmed ? 0.3 : 1}
                      >{n.count}</text>
                      {/* Label */}
                      <text x={n.x} y={n.y + n.r + 14}
                        textAnchor="middle"
                        fill={isDimmed ? "rgba(148,163,184,0.25)" : "#94a3b8"}
                        fontSize="12" className="transition-all"
                      >
                        {n.label.length > 22 ? n.label.slice(0, 20) + "…" : n.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Detail Panel */}
            {selected ? (
              <div className="w-full lg:w-72 break-words bg-slate-800/60 border border-slate-700/50 rounded-2xl p-5 self-start sticky top-24 shrink-0">
                <div className="flex items-start justify-between mb-4">
                  <h3 className="font-bold text-white leading-snug pr-2">{selected.label}</h3>
                  <button aria-label={t("common.dismiss")} onClick={() => setSelectedLabel(null)} className="text-slate-500 hover:text-white shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 mb-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-400">{t("graph.errorCount")}</span>
                    <span className={`font-bold ${selected.count >= 4 ? "text-red-400" : selected.count >= 2 ? "text-amber-400" : "text-blue-400"}`}>
                      {selected.count}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-400">{t("graph.evidenceStatus")}</span>
                    <span className={`text-sm font-bold ${selected.count >= 4 ? "text-red-400" : selected.count >= 2 ? "text-amber-400" : "text-blue-400"}`}>
                      {getColor(selected.count, t).label}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-700/50">
                  <p className="text-xs font-semibold text-slate-400 mb-2">{t("graph.recentErrors")}</p>
                  <div className="space-y-1.5">
                    {(selected.entries || []).slice(0, 3).map((e, i) => (
                      <div key={i} className="text-xs text-slate-500 bg-slate-700/40 rounded-lg p-2 leading-relaxed">
                        {e.question_condensed || (e.original_question || "").slice(0, 90) || "—"}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-700/50">
                  <p className="text-xs text-slate-500">
                    {selected.count >= 4
                      ? t("graph.highPriority")
                      : selected.count >= 2
                      ? t("graph.improving")
                      : t("graph.moreEvidence")}
                  </p>
                </div>
              </div>
            ) : (
              <div className="w-72 bg-slate-800/40 border border-slate-700/30 rounded-2xl p-5 self-start sticky top-24 shrink-0 hidden lg:block">
                <div className="flex items-center gap-2 mb-4">
                  <Info className="w-4 h-4 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-400">{t("graph.howToRead")}</p>
                </div>
                <div className="space-y-3 text-xs text-slate-500">
                  <div className="flex items-start gap-2">
                    <div className="w-3 h-3 rounded-full bg-red-500 shrink-0 mt-0.5" />
                    <p>{t("graph.redMeaning")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-3 h-3 rounded-full bg-amber-500 shrink-0 mt-0.5" />
                    <p>{t("graph.amberMeaning")}</p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="w-3 h-3 rounded-full bg-blue-500 shrink-0 mt-0.5" />
                    <p>{t("graph.blueMeaning")}</p>
                  </div>
                  <div className="flex items-start gap-2 mt-3 pt-3 border-t border-slate-700/50">
                    <BookOpen className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                    <p>{t("graph.structureMeaning")}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
