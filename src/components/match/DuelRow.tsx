import Link from "next/link";
import type { DuelSummary } from "@/lib/duel";

/** Wiersz spotkania na listach (Start, Mecze). Rozegrane → szczegóły, w toku → powrót do gry. */
export default function DuelRow({
  duel,
  inLeague,
  action,
}: {
  duel: DuelSummary;
  inLeague: boolean;
  action?: React.ReactNode;
}) {
  const side = (id: string) => (duel.winnerId === id ? "text-accent-ink font-bold" : "font-medium");
  return (
    <div className="glass rounded-2xl flex items-center">
      <Link
        href={duel.finished ? `/duel/${duel.duelId}` : `/match/${duel.lastLegId}`}
        className="flex-1 min-w-0 px-4 py-3"
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
          <span className={`truncate ${side(duel.p1Id)}`}>{duel.p1Name}</span>
          <span className="font-mono text-lg font-bold whitespace-nowrap">
            {duel.w1}:{duel.w2}
          </span>
          <span className={`truncate text-right ${side(duel.p2Id)}`}>{duel.p2Name}</span>
        </div>
        <p className="text-xs text-muted text-center mt-0.5">
          {new Date(duel.lastActivity).toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} · {duel.gameMode} · do{" "}
          {duel.target}
          {inLeague && " · Liga"}
          {duel.isDraw && " · remis"}
          {!duel.finished && <span className="text-warn-ink font-semibold"> · W toku, graj dalej</span>}
        </p>
      </Link>
      {action}
    </div>
  );
}
