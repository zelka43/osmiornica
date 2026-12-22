export default function StatTile({ label, value, highlight }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className="bg-surface/60 rounded-xl px-3 py-2.5 flex flex-col gap-0.5">
      <span className="text-[10px] text-muted uppercase tracking-wider">{label}</span>
      <span className={`font-mono text-lg font-bold ${highlight ? "text-accent-ink" : "text-foreground"}`}>
        {value}
      </span>
    </div>
  );
}
