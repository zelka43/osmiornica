"use client";

import { useEffect, useRef, useState } from "react";
import { subscribeToAutodarts } from "@/lib/store";
import { parseBoardPayload, AUTODARTS_OFFLINE_MS, type BoardState } from "@/lib/autodarts";

const now = () => Date.now();

/**
 * Nasłuch stanu tarczy z mostka Autodarts. `onChange(prev, next)` dostaje każdą wiadomość
 * (także heartbeat bez zmian) — tam strona meczu decyduje o zapisie tury.
 */
export function useAutodarts(
  enabled: boolean,
  onChange: (prev: BoardState | null, next: BoardState) => void
): { board: BoardState | null; online: boolean } {
  const [board, setBoard] = useState<BoardState | null>(null);
  const [lastAt, setLastAt] = useState(0);
  const [clock, setClock] = useState(0);
  const boardRef = useRef<BoardState | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = subscribeToAutodarts((payload) => {
      const next = parseBoardPayload(payload);
      if (!next) return;
      const prev = boardRef.current;
      boardRef.current = next;
      setBoard(next);
      setLastAt(now());
      onChangeRef.current(prev, next);
    });
    const tick = setInterval(() => setClock(now()), 5000);
    return () => {
      unsubscribe();
      clearInterval(tick);
      boardRef.current = null;
    };
  }, [enabled]);

  const online = enabled && lastAt > 0 && Math.max(clock, lastAt) - lastAt < AUTODARTS_OFFLINE_MS;
  return { board: enabled ? board : null, online };
}
