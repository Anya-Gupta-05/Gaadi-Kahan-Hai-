/**
 * usePollingState — the one live view of the server, shared by every screen (CLAUDE.md section 13:
 * polling, no websockets, no background timers on the server).
 *
 * - GET /api/state?since= every 2.5 s; POST /api/tick every 5 s.
 * - Messages and events are merged by id; trips, bills, alerts, pending and contacts are replaced.
 * - Paused while the tab is hidden; polls at once when it becomes visible again.
 * - A full reload (no `since`) on start, every ~30 s, after an error, and on refresh(true), so a
 *   server restart or a demo reset from another tab is picked up.
 */
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getJson, postJson } from "./api";
import { primeVoices } from "./tts";
import type { Message, StateResponse, TickResult, TripEvent } from "../types";

const POLL_MS = 2500;
const TICK_MS = 5000;
const FULL_EVERY = 12; // polls

type Live = { data: StateResponse | null; offline: boolean; refresh: (full?: boolean) => Promise<void> };

const LiveContext = createContext<Live | null>(null);

function mergeById<T extends { id: string; createdAt: string }>(prev: T[], next: T[]): T[] {
  if (!next.length) return prev;
  const map = new Map(prev.map((x) => [x.id, x]));
  for (const n of next) map.set(n.id, n);
  return [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function StateProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StateResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const since = useRef<string | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const polls = useRef(0);
  const needFull = useRef(true);

  const refresh = useCallback(async (full = false) => {
    if (full) needFull.current = true;
    if (inFlight.current) await inFlight.current; // never overlap; run again with fresh `since`
    const run = (async () => {
      const isFull = needFull.current || polls.current % FULL_EVERY === 0 || !since.current;
      polls.current += 1;
      const url = isFull ? "/api/state" : `/api/state?since=${encodeURIComponent(since.current!)}`;
      const res = await getJson<StateResponse>(url);
      if (!res.ok) {
        setOffline(true);
        needFull.current = true;
        return;
      }
      needFull.current = false;
      since.current = res.data.serverTime;
      setOffline(false);
      setData((prev) =>
        isFull || !prev
          ? res.data
          : { ...res.data, messages: mergeById<Message>(prev.messages, res.data.messages), events: mergeById<TripEvent>(prev.events, res.data.events) },
      );
    })();
    inFlight.current = run;
    try {
      await run;
    } finally {
      if (inFlight.current === run) inFlight.current = null;
    }
  }, []);

  // Load speech voices early: Chrome fills the list asynchronously, so the first spoken
  // question would otherwise use the default (English) voice.
  useEffect(() => primeVoices(), []);

  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const poll = () => {
      if (visible()) void refresh();
    };
    const tick = () => {
      if (visible()) void postJson<TickResult>("/api/tick");
    };
    const onVisible = () => poll();
    const first = setTimeout(poll, 0);
    const p = setInterval(poll, POLL_MS);
    const t = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(p);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const value = useMemo(() => ({ data, offline, refresh }), [data, offline, refresh]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/** The live server state (null until the first poll), whether the server is unreachable, and refresh(). */
export function usePollingState(): Live {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error("usePollingState must be used inside <StateProvider>");
  return ctx;
}
