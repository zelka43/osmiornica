import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Strzałka powrotu w rogu wyśrodkowanego nagłówka (rodzic musi być `relative`). */
export default function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Wróć"
      className="absolute left-0 top-3 w-11 h-11 rounded-xl glass flex items-center justify-center"
    >
      <ChevronLeft size={20} className="text-muted" />
    </Link>
  );
}
