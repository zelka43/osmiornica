"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Target, Plus, ListOrdered, ChevronRight, Settings } from "lucide-react";
import NavBar from "@/components/ui/NavBar";
import DuelRow from "@/components/match/DuelRow";
import { getMatches, getActiveMatch, getLeagues } from "@/lib/store";
import { groupDuels } from "@/lib/duel";
import { leagueProgress } from "@/lib/league";
import type { League, Match } from "@/types";

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: "easeOut" as const } },
};

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DashboardPage() {
  const router = useRouter();
  const [activeMatch, setActiveMatch] = useState<Match | null>(null);
  const [duelLegs, setDuelLegs] = useState<Match[]>([]);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [mounted, setMounted] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleTitleTap = () => {
    tapCountRef.current++;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      router.push("/dev");
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 2000);
  };

  useEffect(() => {
    async function load() {
      const [am, m, l] = await Promise.all([
        getActiveMatch(),
        getMatches({ withTurns: false }),
        getLeagues(),
      ]);
      setActiveMatch(am);
      setDuelLegs(m.filter((x) => x.matchType === "duel"));
      setLeagues(l);
      setMounted(true);
    }
    load();
  }, []);

  const recentDuels = groupDuels(duelLegs).slice(0, 5);
  const leagueFixtureIds = new Set(leagues.flatMap((l) => l.fixtures.map((f) => f.id)));

  // Najnowsza niedokończona liga; gdy trwa jej mecz, wystarcza karta aktywnego meczu
  const openLeague = leagues
    .map((league) => ({ league, progress: leagueProgress(league, duelLegs) }))
    .find(({ progress }) => !progress.finished);
  const showLeague = openLeague && !openLeague.league.fixtures.some((f) => f.id === activeMatch?.duelId);
  const nextPair = openLeague?.progress.next?.fixture;
  const leagueName = (id: string) =>
    openLeague?.league.playerNames[openLeague.league.playerIds.indexOf(id)] ?? "?";

  if (!mounted) {
    return (
      <div className="flex flex-col min-h-[100dvh]">
        <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
          <div className="space-y-6">
            <div className="skeleton h-12 w-56 mx-auto" />
            <div className="skeleton h-40 w-full rounded-2xl" />
            <div className="skeleton h-16 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-3">
              <div className="skeleton h-24 rounded-2xl" />
              <div className="skeleton h-24 rounded-2xl" />
            </div>
          </div>
        </main>
        <NavBar />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-[100dvh]">
      <main className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="max-w-lg mx-auto space-y-6"
        >
          {/* Title */}
          <motion.div variants={item} className="relative text-center pt-4 pb-2">
            <Link
              href="/settings"
              aria-label="Ustawienia"
              className="absolute right-0 top-2 w-11 h-11 rounded-xl flex items-center justify-center text-muted hover:text-foreground transition-colors"
            >
              <Settings size={20} />
            </Link>
            <h1
              onClick={handleTitleTap}
              className="text-3xl font-bold tracking-tight text-glow-green text-accent-ink cursor-default select-none"
            >
              OŚMIORNICA
            </h1>
            <p className="text-muted text-sm mt-1">
              Profesjonalny licznik punktów
            </p>
          </motion.div>

          {/* Active Match Card */}
          {activeMatch && (
            <motion.div variants={item}>
              <Link href={`/match/${activeMatch.id}`}>
                <div className="glass rounded-2xl p-5 glow-green border border-accent-ink/20 pulse-active transition-transform active:scale-[0.98]">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
                      <Target size={20} className="text-accent-ink" />
                    </div>
                    <div>
                      <p className="text-xs text-accent-ink font-semibold uppercase tracking-wider">
                        Aktywny mecz
                      </p>
                      <p className="text-foreground font-medium">
                        {activeMatch.playerNames.join(" vs ")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted text-sm">
                      {activeMatch.gameMode} &middot;{" "}
                      {formatDate(activeMatch.createdAt)}
                    </span>
                    <span className="text-accent-ink text-sm font-semibold">
                      Kontynuuj mecz &rarr;
                    </span>
                  </div>
                </div>
              </Link>
            </motion.div>
          )}

          {/* Liga w toku */}
          {showLeague && nextPair && (
            <motion.div variants={item}>
              <Link href={`/duel/league/${openLeague.league.id}`} className="block glass rounded-2xl p-5 transition-transform active:scale-[0.98]">
                <div className="flex items-center gap-3">
                  <ListOrdered size={22} className="text-accent-ink shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted">
                      Liga w toku · {openLeague.progress.done}/{openLeague.progress.total} spotkań
                    </p>
                    <p className="font-bold truncate">
                      {leagueName(nextPair.p1Id)} vs {leagueName(nextPair.p2Id)}
                    </p>
                  </div>
                  <ChevronRight size={18} className="text-muted shrink-0" />
                </div>
              </Link>
            </motion.div>
          )}

          {/* Nowy pojedynek */}
          <motion.div variants={item}>
            <Link
              href="/duel/new"
              className="flex items-center gap-4 rounded-2xl bg-accent text-on-accent p-5 transition-transform active:scale-[0.98]"
            >
              <Plus size={26} className="shrink-0" />
              <div>
                <p className="text-lg font-bold">Nowy pojedynek lub liga</p>
                <p className="text-sm">1 na 1 albo każdy z każdym</p>
              </div>
            </Link>
          </motion.div>

          {/* Ostatnie mecze */}
          {recentDuels.length > 0 ? (
            <motion.div variants={item} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-muted">Ostatnie mecze</h2>
                <Link href="/duel" className="text-sm font-semibold text-accent-ink py-2">
                  Wszystkie
                </Link>
              </div>
              {recentDuels.map((d) => (
                <DuelRow key={d.duelId} duel={d} inLeague={leagueFixtureIds.has(d.duelId)} />
              ))}
            </motion.div>
          ) : (
            <motion.div variants={item} className="glass rounded-2xl p-8 text-center">
              <Target size={32} className="text-muted mx-auto mb-3" />
              <p className="text-muted text-sm">Brak rozegranych pojedynków.</p>
            </motion.div>
          )}
        </motion.div>
      </main>
      <NavBar />
    </div>
  );
}
