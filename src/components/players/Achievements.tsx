"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trophy,
  Target,
  Zap,
  TrendingUp,
  Award,
  Flame,
  X,
  Crown,
  Star,
  Hash,
  Crosshair,
  CalendarDays,
  CalendarCheck2,
} from "lucide-react";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import type { AchievementEntry, AchievementKey } from "@/lib/statsCalculator";
import { PLAYER_COLORS, type Player } from "@/types";

const ACHIEVEMENT_META: Record<AchievementKey, { label: string; icon: React.ElementType; color: string; unit?: string }> = {
  mostMatches:     { label: "Najwięcej meczów",    icon: Target,    color: "text-info-ink",   unit: "" },
  mostWins:        { label: "Najwięcej zwycięstw",  icon: Trophy,    color: "text-accent-ink",  unit: "" },
  mostTonPlus:     { label: "Najwięcej 100+",       icon: Zap,       color: "text-warn-ink", unit: "" },
  most180s:        { label: "Najwięcej 180",        icon: Star,      color: "text-warn-ink", unit: "" },
  mostT20T19:      { label: "Najwięcej T20/T19",    icon: Flame,     color: "text-danger-ink",    unit: "" },
  longestStreak:   { label: "Najdłuższa seria",     icon: Crown,     color: "text-extra-ink", unit: "" },
  bestFirst9:      { label: "Najlepszy First 9",    icon: TrendingUp, color: "text-info-ink",  unit: "" },
  bestAvg:         { label: "Najlepsza średnia",    icon: BarChart,  color: "text-accent-ink",  unit: "" },
  bestCheckoutPct:   { label: "Najlepszy CO%",        icon: Award,          color: "text-extra-ink", unit: "%" },
  most26s:           { label: "Najwięcej 26",         icon: Hash,           color: "text-info-ink",   unit: "" },
  highestCheckout:   { label: "Najwyższy checkout",   icon: Crosshair,      color: "text-danger-ink",    unit: "" },
  mostMonthlyTitles: { label: "Gracz miesiąca",       icon: CalendarDays,   color: "text-warn-ink", unit: "" },
  mostWeeklyTitles:  { label: "Gracz tygodnia",       icon: CalendarCheck2, color: "text-accent-ink",  unit: "" },
};

// Placeholder component used in ACHIEVEMENT_META (replaced below)
function BarChart(props: React.SVGProps<SVGSVGElement> & { size?: number }) {
  const s = props.size ?? 24;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  );
}

/** Siatka osiągnięć z podświetlonymi tymi, w których prowadzi gracz; klik pokazuje zestawienie. */
export default function Achievements({
  leaders,
  players,
  playerId,
  labels,
}: {
  leaders: Record<AchievementKey, AchievementEntry>;
  players: Player[];
  playerId: string;
  labels?: Partial<Record<AchievementKey, string>>;
}) {
  const [openKey, setOpenKey] = useState<AchievementKey | null>(null);

  return (
    <div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted px-1">Osiągnięcia</p>
        <div className="grid grid-cols-3 gap-3">
          {(Object.keys(ACHIEVEMENT_META) as AchievementKey[]).map((key) => {
            const meta = ACHIEVEMENT_META[key];
            const entry = leaders[key];
            const isLeader = entry.leaderId === playerId;
            const Icon = meta.icon;
            return (
              <button
                key={key}
                onClick={() => setOpenKey(key)}
                className={`glass rounded-2xl p-3 flex flex-col items-center gap-1 transition-all active:scale-95 ${
                  !isLeader ? "opacity-30" : ""
                }`}
              >
                <Icon
                  size={24}
                  className={isLeader ? meta.color : "text-muted"}
                />
                <span className="text-[10px] text-muted leading-tight text-center">{labels?.[key] ?? meta.label}</span>
                {isLeader && (
                  <span className={`text-xs font-bold font-mono ${meta.color}`}>
                    {key === "bestFirst9" || key === "bestAvg"
                      ? entry.value.toFixed(1)
                      : key === "bestCheckoutPct"
                      ? `${entry.value.toFixed(1)}%`
                      : entry.value}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-muted text-center px-2">Kliknij w pucharek, aby zobaczyć pełne zestawienie</p>
      </div>

      {/* Achievement modal */}
      <AnimatePresence>
        {openKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-6"
            onClick={() => setOpenKey(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="glass rounded-2xl p-5 w-full max-w-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-foreground">
                  {labels?.[openKey] ?? ACHIEVEMENT_META[openKey].label}
                </h3>
                <button onClick={() => setOpenKey(null)} className="text-muted">
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-2">
                {leaders[openKey].allRanked
                  .filter((r) => r.value > 0)
                  .map((r, idx) => {
                    const p = players.find((pl) => pl.id === r.playerId);
                    if (!p) return null;
                    const pColorIdx = players.findIndex((pl) => pl.id === r.playerId) % PLAYER_COLORS.length;
                    const isFirst = idx === 0;
                    const key = openKey;
                    const displayValue =
                      key === "bestFirst9" || key === "bestAvg"
                        ? r.value.toFixed(1)
                        : key === "bestCheckoutPct"
                        ? `${r.value.toFixed(1)}%`
                        : r.value.toString();
                    return (
                      <div
                        key={r.playerId}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2 ${
                          isFirst ? "bg-accent/[0.06] border border-accent-ink/20" : "bg-surface/50"
                        }`}
                      >
                        <span className="text-xs font-mono text-muted w-5 text-center">{idx + 1}</span>
                        <PlayerAvatar
                          avatarUrl={p.avatarUrl}
                          displayName={p.displayName}
                          colorIndex={pColorIdx}
                          size="sm"
                        />
                        <span className={`flex-1 text-sm font-medium truncate ${isFirst ? "text-accent-ink" : "text-foreground"}`}>
                          {p.displayName}
                        </span>
                        <span className={`font-mono text-sm font-bold ${isFirst ? "text-accent-ink" : "text-muted"}`}>
                          {displayValue}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
