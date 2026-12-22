"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Target, BarChart3, IdCard, Swords, Maximize2, Minimize2 } from "lucide-react";
import { motion } from "framer-motion";

const tabs = [
  { label: "Start", icon: Home, href: "/" },
  { label: "Graj", icon: Target, href: "/match/new" },
  { label: "Mecze", icon: Swords, href: "/duel" },
  { label: "Statystyki", icon: BarChart3, href: "/stats" },
  { label: "Gracze", icon: IdCard, href: "/players" },
] as const;

// Ekrany otwierane z zakładki „Graj”
const PLAY_PATHS = ["/match/new", "/match/history", "/duel/new", "/tournament", "/training"];

function activeTab(pathname: string): string {
  if (PLAY_PATHS.some((p) => pathname.startsWith(p))) return "/match/new";
  return ["/duel", "/stats", "/players"].find((p) => pathname.startsWith(p)) ?? pathname;
}

export default function NavBar() {
  const pathname = usePathname();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {}
  };

  const current = activeTab(pathname);

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 glass border-t border-border pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center justify-around h-16">
        {tabs.map((tab) => {
          const active = current === tab.href;
          const Icon = tab.icon;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className="relative flex flex-col items-center justify-center flex-1 h-full gap-1 transition-colors"
            >
              <Icon
                size={22}
                className={
                  active
                    ? "text-accent-ink transition-colors duration-200"
                    : "text-muted transition-colors duration-200"
                }
              />
              <span
                className={`text-[11px] leading-none ${
                  active
                    ? "text-accent-ink text-glow-green"
                    : "text-muted"
                } transition-colors duration-200`}
              >
                {tab.label}
              </span>

              {active && (
                <motion.span
                  layoutId="nav-indicator"
                  className="absolute -bottom-0.5 w-1 h-1 rounded-full bg-accent glow-green"
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                />
              )}
            </Link>
          );
        })}

        {/* Fullscreen toggle */}
        <button
          onClick={toggleFullscreen}
          className="flex flex-col items-center justify-center w-10 h-full gap-1 transition-colors"
        >
          {isFullscreen ? (
            <Minimize2 size={18} className="text-muted" />
          ) : (
            <Maximize2 size={18} className="text-muted" />
          )}
        </button>
      </div>
    </nav>
  );
}
