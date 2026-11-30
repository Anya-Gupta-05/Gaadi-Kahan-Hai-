/**
 * Demo trips loaded with the seed, so Live chats, Trucks, Bills and Alerts are not empty when
 * judges open the app. They are made with the real operations (createOrder → … → confirmDelivery)
 * and the real chat handler, with timestamps earlier today, so events, bills and messages are
 * exactly what the app would have produced.
 *
 * They use only trucks and drivers that the acceptance demo (CLAUDE.md section 18) does not use,
 * and no Sharma Constructions site, so the demo script runs unchanged on top of them:
 *   1. MP 13 GA 7788 · Suresh  → Verma Builders, Vijay Nagar   DELIVERED (weight 300 kg short → alert)
 *   2. MP 09 HG 4521 · Mahesh  → Patel Infra, Dewas            IN_TRANSIT (crossed two tolls)
 *   3. MP 04 HE 1122 · Gopal   → Patel Infra, Bhopal (Bhauri)  AT_WEIGHBRIDGE (operator can reply)
 *
 * Times are real clock times (minutes before "now"), not DEMO_TIME_SCALE minutes: they are history.
 */
import type Database from "better-sqlite3";
import { recordMessage } from "../channels";
import * as T from "../channels/templates";
import { approveBill, arriveAtWeighbridge, assignTruck, createDraftBill, createOrder, dispatchTrip } from "./actions";
import { updateTrip } from "./repo";
import { handleSimulatorReply } from "./simulator";
import { makeTx, txEvent, txSend, type Tx } from "./tx";
import type { ChatRole, Trip } from "../types";

type Db = Database.Database;

export function seedDemoTrips(db: Db, nowIso: string = new Date().toISOString()): void {
  const base = Date.parse(nowIso);
  const at = (minutesAgo: number) => new Date(base - minutesAgo * 60_000).toISOString();
  const step = <R>(minutesAgo: number, fn: (tx: Tx) => R): R => {
    const tx = makeTx(db, at(minutesAgo));
    return db.transaction(() => fn(tx))();
  };
  const said = (minutesAgo: number, tripId: string, contactRole: ChatRole, contactId: string, text: string) =>
    recordMessage(db, { tripId, contactRole, contactId, direction: "IN", text, textLang: /[ऀ-ॿ]/.test(text) ? "hi" : "en", kind: "TEXT" }, at(minutesAgo));
  const reply = (minutesAgo: number, contactRole: ChatRole, contactId: string, text: string) =>
    handleSimulatorReply(db, { contactRole, contactId, text }, at(minutesAgo));
  const billed = (tripId: string, minutesAgo: number, tons: number, rate: number) => {
    const bill = step(minutesAgo, (tx) => createDraftBill(tx, tripId, tons, rate));
    step(minutesAgo - 4, (tx) => approveBill(tx, bill.id, "ACCOUNTANT"));
  };
  /** A toll crossing as Phase 6 will record it: location + ETA, event, short update to the receiver. */
  const toll = (trip: Trip, minutesAgo: number, name: string, nameHi: string, eta: string) =>
    step(minutesAgo, (tx) => {
      updateTrip(tx.db, trip.id, { lastLocation: name, eta }, tx.now);
      txEvent(tx, { tripId: trip.id, type: "TOLL_CROSSED", actor: "SYSTEM", payload: { toll: name } });
      const rep = tx.look.receiverRep(tx.look.site(trip.siteId));
      txSend(tx, { tripId: trip.id, to: rep, msg: T.tollUpdateToRep({ truck: tx.look.truck(trip.truckId).display, tollHi: nameHi, eta, now: tx.now }), key: "toll.receiver", actor: "SYSTEM" });
    });

  // 1 — Delivered this morning, with a weight mismatch alert.
  const t1 = step(300, (tx) => createOrder(tx, { customerId: "cust_2", siteId: "site_3", materialId: "mat_2", quantityTons: 18, expectedAt: at(200) }));
  step(292, (tx) => assignTruck(tx, t1.id, "trk_4", "drv_3"));
  said(288, t1.id, "DRIVER", "drv_3", "Theek hai Seth ji, load ho raha hai");
  billed(t1.id, 280, 18, 58);
  step(270, (tx) => dispatchTrip(tx, t1.id));
  said(266, t1.id, "RECEIVER_REP", "site_3", "Ji, site pe intezaar kar rahe hain");
  step(220, (tx) => arriveAtWeighbridge(tx, t1.id));
  reply(216, "WEIGHBRIDGE", "wb_3", "MP 13 GA 7788 net 17.7 ton");
  said(212, t1.id, "DRIVER", "drv_3", "Seth ji, kaante pe 17.7 aaya, parchi le li hai");
  reply(196, "RECEIVER_REP", "site_3", "Maal mil gaya, dhanyavaad");

  // 3 — At the weighbridge now: the operator chat can reply "MP 04 HE 1122 net 25 ton".
  const t3 = step(240, (tx) => createOrder(tx, { customerId: "cust_3", siteId: "site_4", materialId: "mat_3", quantityTons: 25, expectedAt: null }));
  step(234, (tx) => assignTruck(tx, t3.id, "trk_5", "drv_5"));
  billed(t3.id, 226, 25, 64);
  const t3d = step(214, (tx) => dispatchTrip(tx, t3.id));
  toll(t3d, 139, "Sonkatch", "सोनकच्छ", at(-15));
  said(120, t3.id, "DRIVER", "drv_5", "Seth ji, Ashta paar ho gaye");
  toll(t3d, 49, "Bhopal bypass", "भोपाल बायपास", at(-10));
  step(14, (tx) => arriveAtWeighbridge(tx, t3.id));
  said(12, t3.id, "DRIVER", "drv_5", "Kaante pe line lagi hai, 10 minute lagenge");
  said(9, t3.id, "RECEIVER_REP", "site_4", "Theek hai, tulne ke baad seedha site pe bhej dena");

  // 2 — On the road to Dewas.
  const t2 = step(95, (tx) => createOrder(tx, { customerId: "cust_3", siteId: "site_6", materialId: "mat_5", quantityTons: 15, expectedAt: at(-30) }));
  step(88, (tx) => assignTruck(tx, t2.id, "trk_3", "drv_4"));
  billed(t2.id, 80, 15, 52);
  const t2d = step(40, (tx) => dispatchTrip(tx, t2.id));
  toll(t2d, 20, "Mangliya", "मांगलिया", at(-28));
  said(6, t2.id, "DRIVER", "drv_4", "Seth ji, Shipra nikal gaye, aadhe ghante mein pahunch jayenge");
  toll(t2d, 4, "Shipra", "शिप्रा", at(-25));
}
