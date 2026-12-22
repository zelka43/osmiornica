import { describe, it, expect } from "vitest";
import {
  parseBoardPayload,
  effectiveDarts,
  padTurn,
  isTakeout,
  isVisitUsed,
  rememberAutoVisit,
  autoTurnId,
  type BoardState,
} from "./autodarts";
import type { Dart } from "@/types";

const d = (segment: number, multiplier: 1 | 2 | 3): Dart => ({ segment, multiplier, score: segment * multiplier });
const board = (visit: string, darts: Dart[], status = "Throw"): BoardState => ({ visit, darts, status, event: "" });

describe("autodarts: odczyt wiadomości mostka", () => {
  it("poprawna wizyta", () => {
    const b = parseBoardPayload({ v: 1, visit: "x-1", darts: [[20, 3], [25, 2], [0, 1]], status: "Throw", event: "Throw detected" });
    expect(b?.darts).toEqual([d(20, 3), d(25, 2), d(0, 1)]);
    expect(b?.visit).toBe("x-1");
  });

  it("śmieci → null", () => {
    expect(parseBoardPayload(null)).toBeNull();
    expect(parseBoardPayload({ visit: "x", darts: [[25, 3]] })).toBeNull();
    expect(parseBoardPayload({ visit: "x", darts: [[21, 1]] })).toBeNull();
    expect(parseBoardPayload({ darts: [] })).toBeNull();
  });

  it("wyjmowanie lotek", () => {
    expect(isTakeout(board("a", [], "Takeout in progress"))).toBe(true);
    expect(isTakeout(board("a", [], "Throw"))).toBe(false);
  });
});

describe("autodarts: lotki w polu wpisu", () => {
  it("bez korekty = lotki z kamer; zapisana wizyta = pusto", () => {
    const b = board("a", [d(20, 3), d(19, 1)]);
    expect(effectiveDarts(b, null, false)).toEqual(b.darts);
    expect(effectiveDarts(b, null, true)).toEqual([]);
  });

  it("korekta drugiej lotki, potem trzecia z kamer dochodzi na koniec", () => {
    const edit = { visit: "a", darts: [d(20, 3), d(5, 1)], boardLen: 2 };
    const b3 = board("a", [d(20, 3), d(1, 1), d(20, 1)]);
    expect(effectiveDarts(b3, edit, false)).toEqual([d(20, 3), d(5, 1), d(20, 1)]);
  });

  it("korekta z poprzedniej wizyty jest ignorowana", () => {
    const edit = { visit: "a", darts: [d(1, 1)], boardLen: 1 };
    expect(effectiveDarts(board("b", [d(20, 1)]), edit, false)).toEqual([d(20, 1)]);
  });

  it("dopełnienie tury pudłami, ale nie przy checkoucie/buście", () => {
    expect(padTurn(301, [d(20, 3)])).toHaveLength(3);
    expect(padTurn(40, [d(20, 2)])).toHaveLength(1); // checkout D20
    expect(padTurn(10, [d(20, 1)])).toHaveLength(1); // bust
  });
});

describe("autodarts: wizyta nie przecieka do kolejnego meczu", () => {
  it("checkout w meczu A → w nowym legu B te same lotki są ignorowane", () => {
    rememberAutoVisit("s-7", "A");
    expect(isVisitUsed("s-7", { id: "A", turns: [{ id: autoTurnId("s-7") }] })).toBe(true);
    expect(isVisitUsed("s-7", { id: "B", turns: [] })).toBe(true);
  });

  it("cofnięcie tury w tym samym meczu przywraca lotki do poprawki", () => {
    rememberAutoVisit("s-8", "A");
    expect(isVisitUsed("s-8", { id: "A", turns: [] })).toBe(false);
  });

  it("nowa wizyta jest wolna", () => {
    expect(isVisitUsed("s-9", { id: "B", turns: [] })).toBe(false);
  });
});
