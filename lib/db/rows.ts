/**
 * Mapping between SQLite rows (snake_case, JSON as TEXT) and lib/types.ts (camelCase).
 * `fromXRow` reads a row; `toXRow` produces named parameters for INSERT/UPDATE statements.
 */
import type {
  Bill,
  Business,
  Customer,
  Driver,
  Material,
  Message,
  PendingCommand,
  Route,
  Site,
  Trip,
  TripEvent,
  Truck,
  Weighbridge,
} from "../types";

type Row = Record<string, unknown>;

const str = (v: unknown): string => String(v);
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown, fallback: T): T => {
  if (v === null || v === undefined || v === "") return fallback;
  return JSON.parse(String(v)) as T;
};

// business ---------------------------------------------------------------------

export const fromBusinessRow = (r: Row): Business => ({
  name: str(r.name),
  gstin: str(r.gstin),
  address: str(r.address),
  stateCode: str(r.state_code),
  invoicePrefix: str(r.invoice_prefix),
  phone: str(r.phone),
});

export const toBusinessRow = (b: Business) => ({
  id: 1,
  name: b.name,
  gstin: b.gstin,
  address: b.address,
  state_code: b.stateCode,
  invoice_prefix: b.invoicePrefix,
  phone: b.phone,
});

// customers --------------------------------------------------------------------

export const fromCustomerRow = (r: Row): Customer => ({
  id: str(r.id),
  name: str(r.name),
  nameHi: str(r.name_hi),
  aliases: json<string[]>(r.aliases, []),
  gstin: strOrNull(r.gstin),
  mainPhone: str(r.main_phone),
  defaultRepName: str(r.default_rep_name),
  defaultRepNameHi: strOrNull(r.default_rep_name_hi),
  defaultRepPhone: str(r.default_rep_phone),
});

export const toCustomerRow = (c: Customer) => ({
  id: c.id,
  name: c.name,
  name_hi: c.nameHi,
  aliases: JSON.stringify(c.aliases),
  gstin: c.gstin,
  main_phone: c.mainPhone,
  default_rep_name: c.defaultRepName,
  default_rep_name_hi: c.defaultRepNameHi,
  default_rep_phone: c.defaultRepPhone,
});

// sites ------------------------------------------------------------------------

export const fromSiteRow = (r: Row): Site => ({
  id: str(r.id),
  customerId: str(r.customer_id),
  name: str(r.name),
  nameHi: str(r.name_hi),
  aliases: json<string[]>(r.aliases, []),
  address: str(r.address),
  pin: str(r.pin),
  stateCode: str(r.state_code),
  repName: strOrNull(r.rep_name),
  repNameHi: strOrNull(r.rep_name_hi),
  repPhone: strOrNull(r.rep_phone),
  weighbridgeId: strOrNull(r.weighbridge_id),
  routeId: strOrNull(r.route_id),
});

export const toSiteRow = (s: Site) => ({
  id: s.id,
  customer_id: s.customerId,
  name: s.name,
  name_hi: s.nameHi,
  aliases: JSON.stringify(s.aliases),
  address: s.address,
  pin: s.pin,
  state_code: s.stateCode,
  rep_name: s.repName,
  rep_name_hi: s.repNameHi,
  rep_phone: s.repPhone,
  weighbridge_id: s.weighbridgeId,
  route_id: s.routeId,
});

// drivers ----------------------------------------------------------------------

export const fromDriverRow = (r: Row): Driver => ({
  id: str(r.id),
  name: str(r.name),
  nameHi: str(r.name_hi),
  aliases: json<string[]>(r.aliases, []),
  phone: str(r.phone),
});

export const toDriverRow = (d: Driver) => ({
  id: d.id,
  name: d.name,
  name_hi: d.nameHi,
  aliases: JSON.stringify(d.aliases),
  phone: d.phone,
});

// trucks -----------------------------------------------------------------------

export const fromTruckRow = (r: Row): Truck => ({
  id: str(r.id),
  regNumber: str(r.reg_number),
  display: str(r.display),
  rto: str(r.rto),
  last4: str(r.last4),
  defaultDriverId: strOrNull(r.default_driver_id),
});

export const toTruckRow = (t: Truck) => ({
  id: t.id,
  reg_number: t.regNumber,
  display: t.display,
  rto: t.rto,
  last4: t.last4,
  default_driver_id: t.defaultDriverId,
});

// materials --------------------------------------------------------------------

export const fromMaterialRow = (r: Row): Material => ({
  id: str(r.id),
  name: str(r.name),
  nameHi: str(r.name_hi),
  sizeMm: numOrNull(r.size_mm),
  aliases: json<string[]>(r.aliases, []),
  hsn: str(r.hsn),
  gstRate: num(r.gst_rate),
});

export const toMaterialRow = (m: Material) => ({
  id: m.id,
  name: m.name,
  name_hi: m.nameHi,
  size_mm: m.sizeMm,
  aliases: JSON.stringify(m.aliases),
  hsn: m.hsn,
  gst_rate: m.gstRate,
});

// weighbridges -----------------------------------------------------------------

export const fromWeighbridgeRow = (r: Row): Weighbridge => ({
  id: str(r.id),
  name: str(r.name),
  operatorName: str(r.operator_name),
  operatorNameHi: str(r.operator_name_hi),
  operatorPhone: str(r.operator_phone),
  nearSiteIds: json<string[]>(r.near_site_ids, []),
});

export const toWeighbridgeRow = (w: Weighbridge) => ({
  id: w.id,
  name: w.name,
  operator_name: w.operatorName,
  operator_name_hi: w.operatorNameHi,
  operator_phone: w.operatorPhone,
  near_site_ids: JSON.stringify(w.nearSiteIds),
});

// routes -----------------------------------------------------------------------

export const fromRouteRow = (r: Row): Route => ({
  id: str(r.id),
  name: str(r.name),
  tollPoints: json<Route["tollPoints"]>(r.toll_points, []),
  totalMinutes: num(r.total_minutes),
});

export const toRouteRow = (r: Route) => ({
  id: r.id,
  name: r.name,
  toll_points: JSON.stringify(r.tollPoints),
  total_minutes: r.totalMinutes,
});

// trips ------------------------------------------------------------------------

export const fromTripRow = (r: Row): Trip => ({
  id: str(r.id),
  customerId: str(r.customer_id),
  siteId: str(r.site_id),
  materialId: str(r.material_id),
  quantityTons: num(r.quantity_tons),
  expectedAt: strOrNull(r.expected_at),
  truckId: strOrNull(r.truck_id),
  driverId: strOrNull(r.driver_id),
  stage: str(r.stage) as Trip["stage"],
  lastLocation: strOrNull(r.last_location),
  eta: strOrNull(r.eta),
  weighbridgeWeightTons: numOrNull(r.weighbridge_weight_tons),
  createdAt: str(r.created_at),
  updatedAt: str(r.updated_at),
});

export const toTripRow = (t: Trip) => ({
  id: t.id,
  customer_id: t.customerId,
  site_id: t.siteId,
  material_id: t.materialId,
  quantity_tons: t.quantityTons,
  expected_at: t.expectedAt,
  truck_id: t.truckId,
  driver_id: t.driverId,
  stage: t.stage,
  last_location: t.lastLocation,
  eta: t.eta,
  weighbridge_weight_tons: t.weighbridgeWeightTons,
  created_at: t.createdAt,
  updated_at: t.updatedAt,
});

// bills ------------------------------------------------------------------------

export const fromBillRow = (r: Row): Bill => ({
  id: str(r.id),
  tripId: str(r.trip_id),
  invoiceNumber: strOrNull(r.invoice_number),
  quantityTons: num(r.quantity_tons),
  ratePerTon: num(r.rate_per_ton),
  taxableValue: num(r.taxable_value),
  cgst: num(r.cgst),
  sgst: num(r.sgst),
  igst: num(r.igst),
  roundOff: num(r.round_off),
  total: num(r.total),
  status: str(r.status) as Bill["status"],
  approvedBy: strOrNull(r.approved_by) as Bill["approvedBy"],
  approvedAt: strOrNull(r.approved_at),
  notes: strOrNull(r.notes),
  createdAt: str(r.created_at),
});

export const toBillRow = (b: Bill) => ({
  id: b.id,
  trip_id: b.tripId,
  invoice_number: b.invoiceNumber,
  quantity_tons: b.quantityTons,
  rate_per_ton: b.ratePerTon,
  taxable_value: b.taxableValue,
  cgst: b.cgst,
  sgst: b.sgst,
  igst: b.igst,
  round_off: b.roundOff,
  total: b.total,
  status: b.status,
  approved_by: b.approvedBy,
  approved_at: b.approvedAt,
  notes: b.notes,
  created_at: b.createdAt,
});

// messages ---------------------------------------------------------------------

export const fromMessageRow = (r: Row): Message => ({
  id: str(r.id),
  tripId: strOrNull(r.trip_id),
  contactRole: str(r.contact_role) as Message["contactRole"],
  contactId: str(r.contact_id),
  direction: str(r.direction) as Message["direction"],
  text: str(r.text),
  textLang: str(r.text_lang) as Message["textLang"],
  kind: str(r.kind) as Message["kind"],
  documentUrl: strOrNull(r.document_url),
  createdAt: str(r.created_at),
  textEn: strOrNull(r.text_en),
  textHinglish: strOrNull(r.text_hinglish),
});

export const toMessageRow = (m: Message) => ({
  id: m.id,
  trip_id: m.tripId,
  contact_role: m.contactRole,
  contact_id: m.contactId,
  direction: m.direction,
  text: m.text,
  text_lang: m.textLang,
  kind: m.kind,
  document_url: m.documentUrl,
  created_at: m.createdAt,
  text_en: m.textEn ?? null,
  text_hinglish: m.textHinglish ?? null,
});

// events -----------------------------------------------------------------------

export const fromEventRow = (r: Row): TripEvent => ({
  id: str(r.id),
  tripId: str(r.trip_id),
  type: str(r.type) as TripEvent["type"],
  fromStage: strOrNull(r.from_stage) as TripEvent["fromStage"],
  toStage: strOrNull(r.to_stage) as TripEvent["toStage"],
  payload: json<Record<string, unknown>>(r.payload, {}),
  actor: str(r.actor) as TripEvent["actor"],
  createdAt: str(r.created_at),
});

export const toEventRow = (e: TripEvent) => ({
  id: e.id,
  trip_id: e.tripId,
  type: e.type,
  from_stage: e.fromStage,
  to_stage: e.toStage,
  payload: JSON.stringify(e.payload),
  actor: e.actor,
  created_at: e.createdAt,
});

// pending_commands -------------------------------------------------------------

export const fromPendingCommandRow = (r: Row): PendingCommand => ({
  id: str(r.id),
  transcript: str(r.transcript),
  source: json<PendingCommand["source"]>(r.source, "OWNER"),
  parsed: json<PendingCommand["parsed"]>(r.parsed, {
    intent: "UNKNOWN",
    fields: {},
    missing: [],
    confidence: 0,
    heard: "",
  }),
  missingFields: json<string[]>(r.missing_fields, []),
  clarification: json<PendingCommand["clarification"]>(r.clarification, null),
  status: str(r.status) as PendingCommand["status"],
  createdAt: str(r.created_at),
  card: json<PendingCommand["card"]>(r.card, null),
});

export const toPendingCommandRow = (p: PendingCommand) => ({
  id: p.id,
  transcript: p.transcript,
  source: JSON.stringify(p.source),
  parsed: JSON.stringify(p.parsed),
  missing_fields: JSON.stringify(p.missingFields),
  clarification: p.clarification === null ? null : JSON.stringify(p.clarification),
  status: p.status,
  created_at: p.createdAt,
  card: p.card ? JSON.stringify(p.card) : null,
});

/** `INSERT INTO table (a, b) VALUES (@a, @b)` for the keys of a row object. */
export function insertSql(table: string, row: Record<string, unknown>, verb = "INSERT"): string {
  const cols = Object.keys(row);
  return `${verb} INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `@${c}`).join(", ")})`;
}
