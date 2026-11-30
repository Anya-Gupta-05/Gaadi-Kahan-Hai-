/**
 * POST /api/tick — time-based rules, evaluated lazily whenever the UI polls (no background timers,
 * CLAUDE.md section 13). Idempotent: calling it often never repeats a step.
 *   1. Auto-run trips cross due tolls and then arrive at the weighbridge (lib/trips/tracking.ts).
 *   2. Missed checkpoints: ask the driver, ask again, then one owner alert.
 */
import type Database from "better-sqlite3";
import { nowIso } from "../db";
import type { TickResult } from "../types";
import { followUpMissedCheckpoints, runAutoRuns } from "./tracking";
import { makeTx } from "./tx";

type Db = Database.Database;

export function runTick(db: Db, now: string = nowIso()): TickResult {
  const tx = makeTx(db, now);
  db.transaction(() => {
    runAutoRuns(tx);
    followUpMissedCheckpoints(tx);
  })();
  return { now, messages: tx.out.messages, events: tx.out.events };
}
