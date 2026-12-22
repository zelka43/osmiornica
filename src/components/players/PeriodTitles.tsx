"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Trophy } from "lucide-react";
import type { PeriodMedals } from "@/lib/statsCalculator";

/** Medale gracza za zakończone tygodnie, miesiące i lata. */
export default function PeriodTitles({
  titles: periodTitles,
}: {
  titles: { weekly: PeriodMedals; monthly: PeriodMedals; yearly: PeriodMedals };
}) {
  const [openTrophyPanel, setOpenTrophyPanel] = useState<"weekly" | "monthly" | "yearly" | null>(null);

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted px-1">Tytuły okresowe</p>
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            { key: "weekly"  as const, label: "Tygodnia",  medals: periodTitles.weekly  },
            { key: "monthly" as const, label: "Miesiąca",  medals: periodTitles.monthly },
            { key: "yearly"  as const, label: "Roku",      medals: periodTitles.yearly  },
          ]
        ).map(({ key, label, medals }) => {
          const hasAny = medals.gold > 0 || medals.silver > 0 || medals.bronze > 0;
          const topColor = medals.gold > 0 ? "text-yellow-400 drog:text-amber-700" : medals.silver > 0 ? "text-gray-300 drog:text-gray-600" : medals.bronze > 0 ? "text-amber-600 drog:text-amber-800" : "text-muted";
          const topCount = medals.gold > 0 ? medals.gold : medals.silver > 0 ? medals.silver : medals.bronze;
          const isOpen = openTrophyPanel === key;
          return (
            <button
              key={key}
              onClick={() => setOpenTrophyPanel(isOpen ? null : key)}
              className={`glass rounded-2xl p-3 flex flex-col items-center gap-1 transition-all active:scale-95 ${!hasAny ? "opacity-30" : ""}`}
            >
              <Trophy size={28} className={topColor} />
              <span className="text-[10px] text-muted leading-tight text-center">Gracz<br />{label}</span>
              {hasAny && <span className={`text-xs font-bold ${topColor}`}>×{topCount}</span>}
            </button>
          );
        })}
      </div>
      <AnimatePresence>
        {openTrophyPanel && periodTitles[openTrophyPanel] && (() => {
          const medals = periodTitles[openTrophyPanel];
          const label = openTrophyPanel === "weekly" ? "Tygodnia" : openTrophyPanel === "monthly" ? "Miesiąca" : "Roku";
          return (
            <motion.div
              key={openTrophyPanel}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="glass rounded-2xl p-4 space-y-2">
                <p className="text-xs font-semibold text-muted">Gracz {label} — wszystkie medale</p>
                {medals.gold > 0 && (
                  <div className="flex items-center gap-2">
                    <Trophy size={16} className="text-yellow-400 drog:text-amber-700" />
                    <span className="text-xs text-foreground">Złote: <span className="font-bold text-yellow-400 drog:text-amber-700">×{medals.gold}</span></span>
                  </div>
                )}
                {medals.silver > 0 && (
                  <div className="flex items-center gap-2">
                    <Trophy size={16} className="text-gray-300 drog:text-gray-600" />
                    <span className="text-xs text-foreground">Srebrne: <span className="font-bold text-gray-300 drog:text-gray-600">×{medals.silver}</span></span>
                  </div>
                )}
                {medals.bronze > 0 && (
                  <div className="flex items-center gap-2">
                    <Trophy size={16} className="text-amber-600 drog:text-amber-800" />
                    <span className="text-xs text-foreground">Brązowe: <span className="font-bold text-amber-600 drog:text-amber-800">×{medals.bronze}</span></span>
                  </div>
                )}
                {medals.gold === 0 && medals.silver === 0 && medals.bronze === 0 && (
                  <p className="text-xs text-muted">Brak tytułów w tym okresie</p>
                )}
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
