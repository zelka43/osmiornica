import type { League, LeagueFixture, Match } from "@/types";
import { seriesResult, type SeriesResult } from "./duel";

// Mini-liga pojedynków „każdy z każdym”. Czyste funkcje — bez Supabase.

/** Terminarz metodą kołową: każda kolejka to rozłączne pary, przy nieparzystej liczbie pauza. */
export function buildSchedule(
  playerIds: string[],
  doubleRound: boolean,
  makeId: () => string
): LeagueFixture[] {
  const slots: (string | null)[] = [...playerIds];
  if (slots.length % 2 === 1) slots.push(null); // pauza
  const n = slots.length;
  const rounds = n - 1;
  const firstLeg: LeagueFixture[] = [];
  let rot = slots.slice(1);

  for (let r = 0; r < rounds; r++) {
    const order = [slots[0], ...rot];
    for (let i = 0; i < n / 2; i++) {
      const a = order[i];
      const b = order[n - 1 - i];
      if (!a || !b) continue;
      // Naprzemiennie kto „gospodarzem”, żeby nikt nie zaczynał zawsze jako pierwszy
      const [p1Id, p2Id] = (r + i) % 2 === 0 ? [a, b] : [b, a];
      firstLeg.push({ id: makeId(), round: r + 1, p1Id, p2Id });
    }
    rot = [rot[rot.length - 1], ...rot.slice(0, -1)];
  }

  if (!doubleRound) return firstLeg;
  const returnLeg = firstLeg.map((f) => ({
    id: makeId(),
    round: f.round + rounds,
    p1Id: f.p2Id,
    p2Id: f.p1Id,
  }));
  return [...firstLeg, ...returnLeg];
}

export interface FixtureState {
  fixture: LeagueFixture;
  legs: Match[];
  result: SeriesResult;
}

export function fixtureStates(league: League, allLegs: Match[]): FixtureState[] {
  return league.fixtures.map((fixture) => {
    const legs = allLegs
      .filter((m) => m.duelId === fixture.id)
      .sort((a, b) => a.createdAt - b.createdAt);
    return {
      fixture,
      legs,
      result: seriesResult(legs, [fixture.p1Id, fixture.p2Id], league.legsTarget),
    };
  });
}

/** Spotkania gramy po kolei: następne = pierwsze nierozstrzygnięte. */
export function nextFixture(states: FixtureState[]): FixtureState | null {
  return states.find((s) => !s.result.finished) ?? null;
}

export interface LeagueTableRow {
  playerId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  legsWon: number;
  legsLost: number;
  points: number; // 3 za wygraną, 1 za remis
  avg: number;
  doublesHit: number;
  doublesAttempted: number;
}

/** Mini-tabela: punkty → bilans legów → bezpośrednie mecze (między remisującymi) → średnia. */
export function computeLeagueTable(league: League, states: FixtureState[]): LeagueTableRow[] {
  const rows = new Map<string, LeagueTableRow & { pts: number; darts: number }>();
  for (const pid of league.playerIds) {
    rows.set(pid, { playerId: pid, played: 0, won: 0, drawn: 0, lost: 0, legsWon: 0, legsLost: 0, points: 0, avg: 0, doublesHit: 0, doublesAttempted: 0, pts: 0, darts: 0 });
  }

  for (const { fixture, legs, result } of states) {
    for (const leg of legs) {
      if (leg.status !== "completed") continue;
      for (const pid of [fixture.p1Id, fixture.p2Id]) {
        const row = rows.get(pid);
        const st = leg.scores[pid];
        if (!row || !st) continue;
        if (leg.winnerId === pid) row.legsWon++;
        else if (leg.winnerId) row.legsLost++;
        row.pts += st.pointsScored;
        row.darts += st.dartsThrown;
        row.doublesHit += st.doublesHit;
        row.doublesAttempted += st.doublesAttempted;
      }
    }
    if (!result.finished) continue;
    const r1 = rows.get(fixture.p1Id);
    const r2 = rows.get(fixture.p2Id);
    if (!r1 || !r2) continue;
    r1.played++;
    r2.played++;
    if (result.isDraw) {
      r1.drawn++;
      r2.drawn++;
    } else if (result.winnerId === fixture.p1Id) {
      r1.won++;
      r2.lost++;
    } else {
      r2.won++;
      r1.lost++;
    }
  }

  const table = [...rows.values()].map(({ pts, darts, ...row }) => ({
    ...row,
    points: row.won * 3 + row.drawn,
    avg: darts > 0 ? (pts / darts) * 3 : 0,
  }));

  // Punkty zdobyte w spotkaniach między graczami z grupy remisującej
  const headToHead = (pid: string, group: Set<string>): number => {
    let pts = 0;
    for (const { fixture, result } of states) {
      if (!result.finished) continue;
      const pair = [fixture.p1Id, fixture.p2Id];
      if (!pair.includes(pid) || !pair.every((p) => group.has(p))) continue;
      if (result.isDraw) pts += 1;
      else if (result.winnerId === pid) pts += 3;
    }
    return pts;
  };

  const key = (r: LeagueTableRow) => `${r.points}|${r.legsWon - r.legsLost}`;
  const groups = new Map<string, Set<string>>();
  for (const r of table) {
    const g = groups.get(key(r)) ?? new Set<string>();
    g.add(r.playerId);
    groups.set(key(r), g);
  }

  return table.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const diff = b.legsWon - b.legsLost - (a.legsWon - a.legsLost);
    if (diff !== 0) return diff;
    const group = groups.get(key(a))!;
    const h2h = headToHead(b.playerId, group) - headToHead(a.playerId, group);
    if (h2h !== 0) return h2h;
    return b.avg - a.avg;
  });
}

export interface LeagueProgress {
  done: number;
  total: number;
  finished: boolean;
  next: FixtureState | null;
  leader: { name: string; points: number } | null; // null, dopóki nic nie rozegrano
}

/** Skrót stanu ligi do kart na listach. */
export function leagueProgress(league: League, allLegs: Match[]): LeagueProgress {
  const states = fixtureStates(league, allLegs);
  const done = states.filter((s) => s.result.finished).length;
  const top = done > 0 ? computeLeagueTable(league, states)[0] : undefined;
  return {
    done,
    total: states.length,
    finished: done === states.length,
    next: nextFixture(states),
    leader: top ? { name: league.playerNames[league.playerIds.indexOf(top.playerId)] ?? "?", points: top.points } : null,
  };
}
