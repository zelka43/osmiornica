"use client";

import { useEffect, useState, useMemo } from "react";
import { motion } from "framer-motion";
import { Target } from "lucide-react";
import { useRouter } from "next/navigation";
import NavBar from "@/components/ui/NavBar";
import PlayerAvatar from "@/components/ui/PlayerAvatar";
import DartboardHeatmap from "@/components/ui/DartboardHeatmap";
import BackLink from "@/components/ui/BackLink";
import PeriodTitles from "@/components/players/PeriodTitles";
import Achievements from "@/components/players/Achievements";
import StatTile from "@/components/players/StatTile";
import { getPlayers, getAppSetting } from "@/lib/store";
import { getRankedCompletedMatches } from "@/lib/matchCache";
import {
  calculateThreeDartAvg,
  calculateCheckoutPercentage,
  computeT20T19Count,
  computeFavoriteDouble,
  computeHighestCheckout,
  computeWinStreak,
  computeAvgFirst9Avg,
  computePeriodTitles,
  computeAchievementLeaders,
  compareTiebreak,
} from "@/lib/statsCalculator";
import type { Player, Match } from "@/types";
import { PLAYER_COLORS } from "@/types";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};
const item = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" as const } },
};

type RankingMode = "winpct" | "points" | "rating";

function computeRatingValue(player: Player, matches: Match[], mode: RankingMode): number {
  const s = player.stats;
  if (s.matchesPlayed === 0) return 0;
  const winPct = s.matchesWon / s.matchesPlayed;
  if (mode === "winpct") return winPct;
  const completed = matches.filter(
    (m) => m.status === "completed" && (m.matchType ?? "ranked") === "ranked" && m.playerIds.includes(player.id)
  );
  if (mode === "points") {
    const defeated = completed
      .filter((m) => m.winnerId === player.id)
      .reduce((sum, m) => sum + m.playerIds.length - 1, 0);
    return defeated * winPct;
  }
  // rating: W/E[W]
  const wins = completed.filter((m) => m.winnerId === player.id).length;
  const expected = completed.reduce((sum, m) => sum + 1 / m.playerIds.length, 0);
  return expected > 0 ? wins / expected : 0;
}

const RING_BY_RANK: Record<number, string> = {
  1: "ring-4 ring-yellow-400",
  2: "ring-4 ring-gray-300",
  3: "ring-4 ring-amber-600",
};

export default function ClassicPlayersPage() {
  const router = useRouter();
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [mounted, setMounted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rankingMode, setRankingMode] = useState<RankingMode>("rating");

  useEffect(() => {
    async function load() {
      const [p, m, mode] = await Promise.all([getPlayers(), getRankedCompletedMatches(), getAppSetting("ranking_mode")]);
      setPlayers(p);
      setMatches(m);
      if (mode === "points" || mode === "winpct" || mode === "rating") setRankingMode(mode);
      if (p.length > 0) setSelectedId(p[0].id);
      setMounted(true);
    }
    load();
  }, []);

  // Rank players by current ranking mode
  const rankedPlayers = useMemo(
    () =>
      [...players]
        .filter((p) => p.stats.matchesPlayed > 0)
        .sort((a, b) => {
          const primary = computeRatingValue(b, matches, rankingMode) - computeRatingValue(a, matches, rankingMode);
          if (primary !== 0) return primary;
          return compareTiebreak(a.stats, b.stats);
        })
        .concat(players.filter((p) => p.stats.matchesPlayed === 0)),
    [players, matches, rankingMode]
  );

  const rankMap = useMemo(() => {
    const map: Record<string, number> = {};
    rankedPlayers.forEach((p, i) => { map[p.id] = i + 1; });
    return map;
  }, [rankedPlayers]);

  // Ring always based on all-time win% — independent of current rankingMode
  const allTimeRingMap = useMemo(() => {
    const sorted = [...players]
      .filter((p) => p.stats.matchesPlayed > 0)
      .sort((a, b) => {
        const wpA = a.stats.matchesWon / a.stats.matchesPlayed;
        const wpB = b.stats.matchesWon / b.stats.matchesPlayed;
        if (wpB !== wpA) return wpB - wpA;
        return compareTiebreak(a.stats, b.stats);
      });
    const map: Record<string, number> = {};
    sorted.forEach((p, i) => { map[p.id] = i + 1; });
    return map;
  }, [players]);

  const selected = players.find((p) => p.id === selectedId) ?? null;
  const completedMatches = useMemo(() => matches.filter((m) => m.status === "completed" && (m.matchType ?? "ranked") === "ranked"), [matches]);

  // Per-player advanced stats (memoised)
  const advancedStats = useMemo(() => {
    if (!selected) return null;
    const id = selected.id;
    const t20t19 = computeT20T19Count(completedMatches, id);
    const hasDetailedData = completedMatches.some(
      (m) => m.playerIds.includes(id) && m.turns.some((t) => t.playerId === id && t.darts.length > 0)
    );
    return {
      t20t19: hasDetailedData ? t20t19 : null,
      favoriteDouble: computeFavoriteDouble(completedMatches, id),
      highestCheckout: computeHighestCheckout(completedMatches, id),
      winStreak: computeWinStreak(completedMatches, id),
      avgFirst9: computeAvgFirst9Avg(completedMatches, id),
    };
  }, [selected, completedMatches]);

  const periodTitles = useMemo(() => {
    if (!selected) return null;
    return computePeriodTitles(completedMatches, selected.id, players.map((p) => p.id));
  }, [selected, completedMatches, players]);

  const achievementLeaders = useMemo(
    () => computeAchievementLeaders(completedMatches, players),
    [completedMatches, players]
  );

  const nemesisOfiara = useMemo(() => {
    if (!selected) return null;
    const id = selected.id;
    // Compute head-to-head directly from match history (more reliable than h2h_records table)
    const h2h: Record<string, { myWins: number; oppWins: number }> = {};
    for (const match of completedMatches) {
      if (!match.playerIds.includes(id) || !match.winnerId) continue;
      if (match.winnerId === id) {
        // Player won — count win against each other participant
        for (const oppId of match.playerIds) {
          if (oppId === id) continue;
          if (!h2h[oppId]) h2h[oppId] = { myWins: 0, oppWins: 0 };
          h2h[oppId].myWins++;
        }
      } else {
        // Player lost — count loss to the winner
        const oppId = match.winnerId;
        if (!h2h[oppId]) h2h[oppId] = { myWins: 0, oppWins: 0 };
        h2h[oppId].oppWins++;
      }
    }
    const entries = Object.entries(h2h).map(([oppId, s]) => ({ oppId, ...s }));
    if (entries.length === 0) return null;
    const nemesis = [...entries].sort((a, b) => b.oppWins - a.oppWins)[0];
    const ofiara  = [...entries].sort((a, b) => b.myWins  - a.myWins )[0];
    return {
      nemesis: { ...nemesis, player: players.find((p) => p.id === nemesis.oppId) ?? null },
      ofiara:  { ...ofiara,  player: players.find((p) => p.id === ofiara.oppId)  ?? null },
    };
  }, [selected, completedMatches, players]);

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 px-4 pt-6 pb-24">
          <div className="max-w-lg mx-auto space-y-4">
            <div className="skeleton h-8 w-40 mx-auto" />
            <div className="skeleton h-28 w-full rounded-2xl" />
            <div className="skeleton h-48 w-full rounded-2xl" />
          </div>
        </main>
        <NavBar />
      </div>
    );
  }

  if (players.length === 0) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 flex flex-col items-center justify-center px-4 pb-24">
          <Target size={40} className="text-muted mb-3 opacity-50" />
          <p className="text-muted text-sm text-center">Brak graczy.<br />Dodaj graczy w ustawieniach.</p>
          <button
            onClick={() => router.push("/players/manage")}
            className="mt-4 px-4 py-2 rounded-xl bg-accent/10 text-accent-ink text-sm font-medium"
          >
            Zarządzaj graczami
          </button>
        </main>
        <NavBar />
      </div>
    );
  }

  const colorIndex = selected ? players.findIndex((p) => p.id === selected.id) % PLAYER_COLORS.length : 0;
  const rank = selected ? (rankMap[selected.id] ?? null) : null;
  const allTimeRing = selected ? (allTimeRingMap[selected.id] ?? null) : null;
  const ringClass = allTimeRing && allTimeRing <= 3 ? RING_BY_RANK[allTimeRing] : "";
  const avg = selected
    ? calculateThreeDartAvg(selected.stats.totalPointsScored, selected.stats.totalDartsThrown)
    : 0;
  const coPct = selected
    ? calculateCheckoutPercentage(selected.stats.doublesHit, selected.stats.doublesAttempted)
    : 0;

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div variants={container} initial="hidden" animate="show" className="max-w-lg mx-auto space-y-5">

          {/* Header */}
          <motion.div variants={item} className="relative text-center pt-4 pb-2">
            <BackLink href="/stats" />
            <h1 className="text-xl font-bold text-foreground">Klasyczne karty</h1>
            <p className="text-sm text-muted">Tylko mecze rankingowe</p>
          </motion.div>

          {/* Player selector + avatar */}
          <motion.div variants={item} className="flex flex-col items-center gap-3">
            {/* Big avatar */}
            {selected && (
              <div className={`rounded-full ${ringClass}`}>
                <PlayerAvatar
                  avatarUrl={selected.avatarUrl}
                  displayName={selected.displayName}
                  colorIndex={colorIndex}
                  size="xl"
                />
              </div>
            )}

            {/* Rank badge */}
            {allTimeRing && (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                allTimeRing === 1 ? "bg-yellow-400/15 text-yellow-400 drog:text-amber-700" :
                allTimeRing === 2 ? "bg-gray-300/15 text-gray-300 drog:text-gray-600" :
                allTimeRing === 3 ? "bg-amber-600/15 text-amber-500 drog:text-amber-700" :
                "bg-surface text-muted"
              }`}>
                #{allTimeRing} all-time
              </span>
            )}

            {/* Dropdown */}
            <div className="relative w-full max-w-xs">
              <select
                value={selectedId ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
                className="w-full appearance-none bg-surface border border-foreground/10 rounded-xl px-4 py-3 pr-8 text-sm text-foreground focus:outline-none focus:border-accent-ink/30"
              >
                {players.map((p) => {
                  const r = allTimeRingMap[p.id];
                  const medal = r === 1 ? "🥇 " : r === 2 ? "🥈 " : r === 3 ? "🥉 " : "";
                  return (
                    <option key={p.id} value={p.id}>
                      {medal}{p.displayName}
                    </option>
                  );
                })}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted text-xs">▼</span>
            </div>
          </motion.div>

          {/* ── SECTION 1+2: Stats ── */}
          {selected && (
            <motion.div variants={item} className="glass rounded-2xl p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <StatTile label="Mecze" value={selected.stats.matchesPlayed} />
                <StatTile label="Zwycięstwa" value={selected.stats.matchesWon} highlight />
                <StatTile label="Średnia" value={avg.toFixed(1)} />
                <StatTile label="CO%" value={coPct > 0 ? `${coPct.toFixed(1)}%` : "—"} />
                <StatTile label="100+" value={selected.stats.tonPlus + selected.stats.oneEighties} />
                <StatTile label="180" value={selected.stats.oneEighties} />
                <StatTile
                  label="T20+T19"
                  value={advancedStats?.t20t19 !== null && advancedStats?.t20t19 !== undefined ? advancedStats.t20t19 : "—"}
                />
                <StatTile
                  label="Rekord CO"
                  value={
                    advancedStats && advancedStats.highestCheckout.value > 0
                      ? `${advancedStats.highestCheckout.value}${advancedStats.highestCheckout.count > 1 ? ` (×${advancedStats.highestCheckout.count})` : ""}`
                      : "—"
                  }
                />
                <StatTile
                  label="Ulubiony D"
                  value={advancedStats?.favoriteDouble ?? "—"}
                />
                <StatTile
                  label="Najl. seria"
                  value={advancedStats?.winStreak ?? "—"}
                />
                <StatTile
                  label="First 9 avg"
                  value={advancedStats && advancedStats.avgFirst9 > 0 ? advancedStats.avgFirst9.toFixed(1) : "—"}
                />
                <StatTile
                  label="Najl. śr."
                  value={selected.stats.bestThreeDartAvg > 0 ? selected.stats.bestThreeDartAvg.toFixed(1) : "—"}
                />
              </div>
            </motion.div>
          )}

          {/* ── SECTION: Heatmapa rzutów ── */}
          {selected && (
            <motion.div variants={item} className="glass rounded-2xl p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">Heatmapa rzutów</p>
              <DartboardHeatmap matches={completedMatches} playerId={selected.id} />
            </motion.div>
          )}

          {/* ── SECTION: Nemesis / Ofiara ── */}
          {selected && nemesisOfiara && (
            <motion.div variants={item} className="glass rounded-2xl p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Pojedynki</p>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">💀</span>
                    <div>
                      <p className="text-[10px] text-muted uppercase tracking-wide">Nemesis</p>
                      <p className="text-sm font-semibold text-foreground">{nemesisOfiara.nemesis.player?.displayName ?? "?"}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-danger-ink">
                    {nemesisOfiara.nemesis.myWins}W – {nemesisOfiara.nemesis.oppWins}L
                  </span>
                </div>
                <div className="border-t border-foreground/5" />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🎯</span>
                    <div>
                      <p className="text-[10px] text-muted uppercase tracking-wide">Ofiara</p>
                      <p className="text-sm font-semibold text-foreground">{nemesisOfiara.ofiara.player?.displayName ?? "?"}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-accent-ink">
                    {nemesisOfiara.ofiara.myWins}W – {nemesisOfiara.ofiara.oppWins}L
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          {/* separator */}
          <div className="border-t border-foreground/5" />

          {/* ── SECTION 3: Period trophies ── */}
          {selected && periodTitles && (
            <motion.div variants={item}>
              <PeriodTitles titles={periodTitles} />
            </motion.div>
          )}

          {/* separator */}
          <div className="border-t border-foreground/5" />

          {/* ── SECTION 4: Achievement trophies ── */}
          {selected && (
            <motion.div variants={item}>
              <Achievements leaders={achievementLeaders} players={players} playerId={selected.id} />
            </motion.div>
          )}
        </motion.div>
      </main>

      <NavBar />
    </div>
  );
}
