import type { Match, Player } from "@/types";
import { computeDuelTable, groupDuels, MIN_DUELS, type DuelSummary } from "./duel";
import { computeDuelPlayerStats } from "./duelStats";
import {
  computeBestFirst9Avg,
  computeHighestCheckout,
  computeMost26Count,
  computeT20T19Count,
  getPeriodRange,
  makeEntry,
  type AchievementEntry,
  type AchievementKey,
  type PeriodMedals,
} from "./statsCalculator";

// Karty graczy i H2H z pojedynków i lig. Mecz = cała seria (spotkanie), nie leg.
// Statystyki rankingowe (`player.stats`) nie mają tu wstępu.

export interface Record3 {
  won: number;
  drawn: number;
  lost: number;
}

/** Bilans gracza z każdym rywalem, tylko rozstrzygnięte spotkania. */
export function duelRivals(duels: DuelSummary[], playerId: string): Map<string, Record3> {
  const out = new Map<string, Record3>();
  for (const d of duels) {
    if (!d.finished || (d.p1Id !== playerId && d.p2Id !== playerId)) continue;
    const rival = d.p1Id === playerId ? d.p2Id : d.p1Id;
    const r = out.get(rival) ?? { won: 0, drawn: 0, lost: 0 };
    if (d.isDraw) r.drawn++;
    else if (d.winnerId === playerId) r.won++;
    else r.lost++;
    out.set(rival, r);
  }
  return out;
}

const ownFinished = (duels: DuelSummary[], playerId: string) =>
  duels.filter((d) => d.finished && (d.p1Id === playerId || d.p2Id === playerId));

/** Najdłuższa seria wygranych spotkań; remis ją przerywa. */
export function duelWinStreak(duels: DuelSummary[], playerId: string): number {
  let max = 0;
  let cur = 0;
  for (const d of ownFinished(duels, playerId).sort((a, b) => a.lastActivity - b.lastActivity)) {
    cur = d.winnerId === playerId ? cur + 1 : 0;
    max = Math.max(max, cur);
  }
  return max;
}

/** Najlepsza średnia w jednym spotkaniu. */
export function bestDuelAvg(duels: DuelSummary[], playerId: string): number {
  return Math.max(0, ...ownFinished(duels, playerId).map((d) => computeDuelPlayerStats(d.legs, playerId).avg));
}

export interface DuelTitles {
  weekly: PeriodMedals;
  monthly: PeriodMedals;
  yearly: PeriodMedals;
}

const PERIODS = ["weekly", "monthly", "yearly"] as const;

/** Minimum spotkań w okresie, żeby walczyć o tytuł. */
export const MIN_DUELS_PERIOD: Record<(typeof PERIODS)[number], number> = { weekly: 5, monthly: 10, yearly: 20 };

/** Medale za zakończone tygodnie, miesiące i lata: miejsca 1–3 wg punktów na mecz. */
export function computeDuelTitles(players: Player[], duels: DuelSummary[]): Map<string, DuelTitles> {
  const medals = (): PeriodMedals => ({ gold: 0, silver: 0, bronze: 0 });
  const out = new Map(
    players.map((p): [string, DuelTitles] => [p.id, { weekly: medals(), monthly: medals(), yearly: medals() }])
  );
  const finished = duels.filter((d) => d.finished);
  if (finished.length === 0) return out;
  const earliest = Math.min(...finished.map((d) => d.lastActivity));

  for (const period of PERIODS) {
    for (let offset = -1; ; offset--) {
      const { start, end } = getPeriodRange(period, offset);
      if (end <= earliest) break;
      const legs = finished.filter((d) => d.lastActivity >= start && d.lastActivity < end).flatMap((d) => d.legs);
      computeDuelTable(players, legs, MIN_DUELS_PERIOD[period])
        .filter((r) => r.ranked)
        .slice(0, 3)
        .forEach((r, i) => out.get(r.playerId)![period][(["gold", "silver", "bronze"] as const)[i]]++);
    }
  }
  return out;
}

export function computeDuelAchievements(
  players: Player[],
  legs: Match[],
  titles: Map<string, DuelTitles>
): Record<AchievementKey, AchievementEntry> {
  const duels = groupDuels(legs);
  const table = new Map(computeDuelTable(players, legs).map((r) => [r.playerId, r]));
  const rank = (value: (playerId: string) => number, min?: number) =>
    makeEntry(players.map((p) => ({ playerId: p.id, value: value(p.id) })), min);

  return {
    mostMatches: rank((id) => table.get(id)?.duelsPlayed ?? 0),
    mostWins: rank((id) => table.get(id)?.duelsWon ?? 0),
    mostTonPlus: rank((id) => (table.get(id)?.tie.tonPlus ?? 0) + (table.get(id)?.tie.oneEighties ?? 0)),
    most180s: rank((id) => table.get(id)?.tie.oneEighties ?? 0),
    mostT20T19: rank((id) => computeT20T19Count(legs, id, "duel")),
    longestStreak: rank((id) => duelWinStreak(duels, id), 3),
    bestFirst9: rank((id) => computeBestFirst9Avg(legs, id, "duel")),
    bestAvg: rank((id) => bestDuelAvg(duels, id)),
    // Procent z garstki prób nic nie znaczy — dopiero od minimum spotkań
    bestCheckoutPct: rank((id) => {
      const r = table.get(id);
      return r && r.duelsPlayed >= MIN_DUELS ? r.doublesPct : 0;
    }),
    most26s: rank((id) => computeMost26Count(legs, id, "duel")),
    highestCheckout: rank((id) => computeHighestCheckout(legs, id, "duel").value),
    mostMonthlyTitles: rank((id) => titles.get(id)?.monthly.gold ?? 0),
    mostWeeklyTitles: rank((id) => titles.get(id)?.weekly.gold ?? 0),
  };
}
