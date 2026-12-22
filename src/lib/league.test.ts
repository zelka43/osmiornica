import { describe, it, expect } from "vitest";
import { buildSchedule, fixtureStates, nextFixture, computeLeagueTable, leagueProgress } from "./league";
import { groupDuels, seriesResult } from "./duel";
import { createMatch, applyQuickTurn, applyRoundLimit, isDrawnLeg } from "./matchEngine";
import type { League, Match } from "@/types";

let seq = 0;
const id = () => `f${++seq}`;

function pairs(fixtures: { p1Id: string; p2Id: string }[]) {
  return fixtures.map((f) => [f.p1Id, f.p2Id].sort().join("-"));
}

/** Zakończony leg pojedynku z wynikiem (winner = null → remis) */
function leg(duelId: string, p1: string, p2: string, winner: string | null, t: number): Match {
  const m = createMatch({
    id: `${duelId}-${t}`,
    createdAt: t,
    gameMode: "501",
    startingScore: 501,
    playerIds: [p1, p2],
    playerNames: [p1, p2],
    matchType: "duel",
    duelId,
    legsTarget: 1,
  });
  for (const pid of [p1, p2]) m.scores[pid] = { ...m.scores[pid], dartsThrown: 30, pointsScored: pid === winner ? 501 : 400 };
  return { ...m, status: "completed", winnerId: winner, winnerName: winner, completedAt: t };
}

describe("buildSchedule", () => {
  it("4 graczy: 3 kolejki, 6 spotkań, każda para raz, każdy gra raz w kolejce", () => {
    const f = buildSchedule(["a", "b", "c", "d"], false, id);
    expect(f).toHaveLength(6);
    expect(new Set(pairs(f)).size).toBe(6);
    for (const r of [1, 2, 3]) {
      const inRound = f.filter((x) => x.round === r).flatMap((x) => [x.p1Id, x.p2Id]);
      expect(new Set(inRound).size).toBe(4);
    }
  });

  it("5 graczy: 10 spotkań w 5 kolejkach (z pauzą)", () => {
    const f = buildSchedule(["a", "b", "c", "d", "e"], false, id);
    expect(f).toHaveLength(10);
    expect(new Set(pairs(f)).size).toBe(10);
    expect(Math.max(...f.map((x) => x.round))).toBe(5);
  });

  it("rewanż: każda para dwa razy, z zamienioną kolejnością", () => {
    const f = buildSchedule(["a", "b", "c"], true, id);
    expect(f).toHaveLength(6);
    const first = f.slice(0, 3);
    const second = f.slice(3);
    second.forEach((s, i) => {
      expect(s.p1Id).toBe(first[i].p2Id);
      expect(s.p2Id).toBe(first[i].p1Id);
    });
  });
});

describe("remis po limicie tur", () => {
  it("leg kończy się remisem, gdy każdy gracz ma 20 tur", () => {
    let m = createMatch({ id: "m", createdAt: 0, gameMode: "501", startingScore: 501, playerIds: ["a", "b"], playerNames: ["A", "B"], matchType: "duel" });
    for (let i = 0; i < 39; i++) m = applyRoundLimit(applyQuickTurn(m, 0, false, 0, `t${i}`, i), 20, i);
    expect(m.status).toBe("active");
    m = applyRoundLimit(applyQuickTurn(m, 0, false, 0, "t39", 39), 20, 39);
    expect(m.status).toBe("completed");
    expect(isDrawnLeg(m)).toBe(true);
  });

  it("seria do 2: maks. 3 legi, 1:1 + remis = remis spotkania", () => {
    const legs = [leg("d", "a", "b", "a", 1), leg("d", "a", "b", "b", 2), leg("d", "a", "b", null, 3)];
    const r = seriesResult(legs, ["a", "b"], 2);
    expect(r.finished).toBe(true);
    expect(r.isDraw).toBe(true);
  });

  it("seria do 2: 1:0 + 2 remisy = wygrana po limicie", () => {
    const legs = [leg("d", "a", "b", "a", 1), leg("d", "a", "b", null, 2), leg("d", "a", "b", null, 3)];
    const r = seriesResult(legs, ["a", "b"], 2);
    expect(r.winnerId).toBe("a");
  });

  it("seria do 1: remisowy leg = remis spotkania", () => {
    const r = seriesResult([leg("d", "a", "b", null, 1)], ["a", "b"], 1);
    expect(r.isDraw).toBe(true);
  });
});

describe("tabela ligi", () => {
  const league: League = {
    id: "L",
    gameMode: "501",
    legsTarget: 1,
    doubleRound: false,
    playerIds: ["a", "b", "c"],
    playerNames: ["A", "B", "C"],
    fixtures: [
      { id: "ab", round: 1, p1Id: "a", p2Id: "b" },
      { id: "ac", round: 2, p1Id: "a", p2Id: "c" },
      { id: "bc", round: 3, p1Id: "b", p2Id: "c" },
    ],
    createdAt: 0,
  };

  it("3 pkt za wygraną, 1 za remis, następny mecz po kolei", () => {
    const legs = [leg("ab", "a", "b", "a", 1), leg("ac", "a", "c", null, 2)];
    const states = fixtureStates(league, legs);
    expect(nextFixture(states)?.fixture.id).toBe("bc");
    const t = computeLeagueTable(league, states);
    expect(t[0]).toMatchObject({ playerId: "a", points: 4, won: 1, drawn: 1 });
    expect(t.find((r) => r.playerId === "c")?.points).toBe(1);
    expect(t.find((r) => r.playerId === "b")?.points).toBe(0);
  });

  it("skrót ligi: postęp, następna para, lider dopiero po pierwszym spotkaniu", () => {
    expect(leagueProgress(league, [])).toMatchObject({ done: 0, total: 3, finished: false, leader: null });
    const p = leagueProgress(league, [leg("ab", "a", "b", "a", 1)]);
    expect(p).toMatchObject({ done: 1, finished: false, leader: { name: "A", points: 3 } });
    expect(p.next?.fixture.id).toBe("ac");
  });

  it("seria w toku wskazuje ostatni leg do wznowienia", () => {
    const first = { ...leg("d", "a", "b", "b", 1), id: "l1", legsTarget: 2 };
    const second = { ...leg("d", "b", "a", null, 2), id: "l2", legsTarget: 2, status: "active" as const };
    expect(groupDuels([second, first])[0]).toMatchObject({ finished: false, lastLegId: "l2", w1: 0, w2: 1 });
  });

  it("sumuje double ze wszystkich legów gracza", () => {
    const legs = [leg("ab", "a", "b", "a", 1), leg("ac", "a", "c", "c", 2)];
    legs[0].scores.a = { ...legs[0].scores.a, doublesHit: 1, doublesAttempted: 4 };
    legs[1].scores.a = { ...legs[1].scores.a, doublesHit: 0, doublesAttempted: 3 };
    const a = computeLeagueTable(league, fixtureStates(league, legs)).find((r) => r.playerId === "a");
    expect(a).toMatchObject({ doublesHit: 1, doublesAttempted: 7, legsWon: 1, legsLost: 1 });
  });

  it("przy równych punktach i bilansie decyduje bezpośredni mecz", () => {
    const four: League = {
      ...league,
      playerIds: ["a", "b", "c", "d"],
      fixtures: ["ab", "cd", "ac", "bd", "ad", "bc"].map((fid, i) => ({ id: fid, round: i + 1, p1Id: fid[0], p2Id: fid[1] })),
    };
    // a i b: po 6 pkt i bilansie +1; a wygrał bezpośredni mecz → a wyżej mimo kolejności alfabetycznej/średniej
    const legs = [
      leg("ab", "a", "b", "a", 1),
      leg("cd", "c", "d", "d", 2),
      leg("ac", "a", "c", "c", 3),
      leg("bd", "b", "d", "b", 4),
      leg("ad", "a", "d", "a", 5),
      leg("bc", "b", "c", "b", 6),
    ];
    // b z lepszą średnią — gdyby H2H nie działało, b byłby wyżej
    legs[3].scores.b.pointsScored = 501; legs[3].scores.b.dartsThrown = 9;
    const t = computeLeagueTable(four, fixtureStates(four, legs));
    expect(t.slice(0, 2).map((r) => [r.playerId, r.points])).toEqual([["a", 6], ["b", 6]]);
  });
});
