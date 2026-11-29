/**
 * Small browser-only hooks built on useSyncExternalStore, so values that do not exist during
 * server rendering (window, Date.now, the URL) never cause hydration mismatches.
 */
"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** false during server render and hydration, true afterwards. */
export function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

// A shared clock that ticks every 15 s (0 on the server = "unknown").
let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const clockListeners = new Set<() => void>();
function subscribeClock(cb: () => void) {
  clockListeners.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      clockListeners.forEach((l) => l());
    }, 15_000);
  }
  return () => {
    clockListeners.delete(cb);
    if (!clockListeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

/** Current time in ms, refreshed every 15 s; 0 before mount. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, () => now, () => 0);
}

/** A query-string parameter, read on the client only. */
export function useQueryParam(name: string): string | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
}
