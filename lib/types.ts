/**
 * Shared types and zod schemas — the contract between lib/, app/api/ and the pages.
 *
 * Owned by Person A (CLAUDE.md section 17). Person B builds against this file and requests
 * changes instead of editing it. Changes must be additive (new optional fields, new enum
 * values) so existing code keeps compiling.
 *
 * Conventions
 * - Every type is `z.infer` of its schema, so runtime validation and types never drift.
 * - Field names are camelCase here; SQLite columns are snake_case (lib/db maps between them).
 * - IDs are TEXT with a prefix (`cust_1`, `trip_7`), see ID_PREFIX.
 * - Timestamps are ISO-8601 strings in UTC (`2026-11-29T17:30:00.000Z`). Display them in
 *   Asia/Kolkata with Intl.DateTimeFormat.
 * - JSON columns (aliases, toll_points, payload, …) are parsed into real arrays/objects.
 * - Hindi text meant to be spoken or sent is Devanagari (CLAUDE.md section 9.3).
 * - Owner-facing text comes in three UI languages (see Lang): `…Hi` (Devanagari), `…En`, and
 *   `…Hinglish` (Hindi in Roman letters, the default UI language). The Hinglish fields are
 *   optional for compatibility; the server always fills them. Messages sent to contacts are
 *   not translated — they stay in the language the contact receives.
 */
import { z } from "zod";

// ─────────────────────────────────────────────────────────────────────────────
// UI languages
// ─────────────────────────────────────────────────────────────────────────────

/** UI languages: Hinglish (Roman Hindi, default), Hindi (Devanagari), English. */
export const LANGS = ["hinglish", "hi", "en"] as const;
export const LangSchema = z.enum(LANGS);
export type Lang = z.infer<typeof LangSchema>;
export const DEFAULT_LANG: Lang = "hinglish";

/** One piece of owner-facing text in every UI language. */
export const LocalizedTextSchema = z.object({ hinglish: z.string(), hi: z.string(), en: z.string() });
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// IDs
// ─────────────────────────────────────────────────────────────────────────────

export const ID_PREFIX = {
  customer: "cust",
  site: "site",
  driver: "drv",
  truck: "trk",
  material: "mat",
  weighbridge: "wb",
  route: "route",
  trip: "trip",
  bill: "bill",
  message: "msg",
  event: "evt",
  pendingCommand: "pc",
} as const;
export type IdKind = keyof typeof ID_PREFIX;

/** Schema for an ID with the given prefix, e.g. idSchema("customer") accepts "cust_1". */
export const idSchema = (kind: IdKind) =>
  z.string().regex(new RegExp(`^${ID_PREFIX[kind]}_[A-Za-z0-9_-]+$`), `expected a ${ID_PREFIX[kind]}_… id`);

export const CustomerIdSchema = idSchema("customer");
export const SiteIdSchema = idSchema("site");
export const DriverIdSchema = idSchema("driver");
export const TruckIdSchema = idSchema("truck");
export const MaterialIdSchema = idSchema("material");
export const WeighbridgeIdSchema = idSchema("weighbridge");
export const RouteIdSchema = idSchema("route");
export const TripIdSchema = idSchema("trip");
export const BillIdSchema = idSchema("bill");
export const MessageIdSchema = idSchema("message");
export const EventIdSchema = idSchema("event");
export const PendingCommandIdSchema = idSchema("pendingCommand");

// ─────────────────────────────────────────────────────────────────────────────
// Primitives
// ─────────────────────────────────────────────────────────────────────────────

/** ISO-8601 timestamp in UTC, e.g. new Date().toISOString(). */
export const IsoDateTimeSchema = z.iso.datetime();
/** Two-digit GST state code, e.g. "23" (Madhya Pradesh), "27" (Maharashtra). */
export const StateCodeSchema = z.string().regex(/^\d{2}$/, "expected a 2-digit state code");
/** 15-character GSTIN; the first two digits are the state code. */
export const GstinSchema = z
  .string()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, "expected a 15-character GSTIN");
/** Six-digit Indian PIN code. */
export const PinSchema = z.string().regex(/^\d{6}$/, "expected a 6-digit PIN");
/** Phone as displayed, e.g. "+91 90000 00011". */
export const PhoneSchema = z.string().min(5).max(20);
/** Alias list: Roman and Devanagari spellings used for matching speech. */
export const AliasesSchema = z.array(z.string().min(1));
export const TonsSchema = z.number().positive().max(1000);
export const RupeesSchema = z.number().nonnegative();

// ─────────────────────────────────────────────────────────────────────────────
// Enums
// ─────────────────────────────────────────────────────────────────────────────

/** Trip stages in forward order (CLAUDE.md section 6). CANCELLED is reachable before IN_TRANSIT. */
export const TRIP_STAGES = [
  "ORDERED",
  "LOADING",
  "BILL_PENDING",
  "BILLED",
  "IN_TRANSIT",
  "AT_WEIGHBRIDGE",
  "WEIGHED",
  "DELIVERED",
  "CANCELLED",
] as const;
export const TripStageSchema = z.enum(TRIP_STAGES);
export type TripStage = z.infer<typeof TripStageSchema>;

/** Stages in which a trip is still active (a truck may have only one active trip). */
export const ACTIVE_TRIP_STAGES = [
  "ORDERED",
  "LOADING",
  "BILL_PENDING",
  "BILLED",
  "IN_TRANSIT",
  "AT_WEIGHBRIDGE",
  "WEIGHED",
] as const satisfies readonly TripStage[];

/** Stages from which CANCELLED is allowed. */
export const CANCELLABLE_TRIP_STAGES = [
  "ORDERED",
  "LOADING",
  "BILL_PENDING",
  "BILLED",
] as const satisfies readonly TripStage[];

/** Labels for UI (Track screen columns, badges). */
export const TRIP_STAGE_LABELS: Record<TripStage, LocalizedText> = {
  ORDERED: { en: "Ordered", hi: "ऑर्डर", hinglish: "Order laga" },
  LOADING: { en: "Loading", hi: "लोडिंग", hinglish: "Loading" },
  BILL_PENDING: { en: "Bill pending", hi: "बिल बाकी", hinglish: "Bill baaki" },
  BILLED: { en: "Billed", hi: "बिल बन गया", hinglish: "Bill ban gaya" },
  IN_TRANSIT: { en: "In transit", hi: "रास्ते में", hinglish: "Raste mein" },
  AT_WEIGHBRIDGE: { en: "At weighbridge", hi: "कांटे पर", hinglish: "Kaante par" },
  WEIGHED: { en: "Weighed", hi: "तौल हो गई", hinglish: "Taul ho gayi" },
  DELIVERED: { en: "Delivered", hi: "माल पहुँच गया", hinglish: "Maal pahunch gaya" },
  CANCELLED: { en: "Cancelled", hi: "रद्द", hinglish: "Radd" },
};

export const BILL_STATUSES = ["DRAFT", "APPROVED", "REJECTED"] as const;
export const BillStatusSchema = z.enum(BILL_STATUSES);
export type BillStatus = z.infer<typeof BillStatusSchema>;

/** Who approved a bill (role switcher on the Bills screen). */
export const APPROVER_ROLES = ["ACCOUNTANT", "OWNER"] as const;
export const ApproverRoleSchema = z.enum(APPROVER_ROLES);
export type ApproverRole = z.infer<typeof ApproverRoleSchema>;

/**
 * Who a message is to/from.
 * `Message.contactId` depends on the role:
 * - DRIVER        → driver id (`drv_…`)
 * - RECEIVER_REP  → site id (`site_…`): one receiver chat per site; the rep is the site's
 *                   rep_name/rep_phone, or the customer's default rep when those are null
 * - WEIGHBRIDGE   → weighbridge id (`wb_…`)
 * - CUSTOMER_MAIN → customer id (`cust_…`)
 * - OWNER         → OWNER_CONTACT_ID ("owner"); OWNER messages are the Owner Console alerts
 */
export const CONTACT_ROLES = ["DRIVER", "RECEIVER_REP", "WEIGHBRIDGE", "CUSTOMER_MAIN", "OWNER"] as const;
export const ContactRoleSchema = z.enum(CONTACT_ROLES);
export type ContactRole = z.infer<typeof ContactRoleSchema>;
export const OWNER_CONTACT_ID = "owner";

/** Roles that have a simulated chat (everyone except the owner). */
export const CHAT_ROLES = ["DRIVER", "RECEIVER_REP", "WEIGHBRIDGE", "CUSTOMER_MAIN"] as const;
export const ChatRoleSchema = z.enum(CHAT_ROLES);
export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const MessageDirectionSchema = z.enum(["OUT", "IN"]);
export type MessageDirection = z.infer<typeof MessageDirectionSchema>;

export const TextLangSchema = z.enum(["hi", "en"]);
export type TextLang = z.infer<typeof TextLangSchema>;

export const MessageKindSchema = z.enum(["TEXT", "VOICE_NOTE", "DOCUMENT"]);
export type MessageKind = z.infer<typeof MessageKindSchema>;

export const PENDING_STATUSES = ["AWAITING_CLARIFICATION", "AWAITING_CONFIRMATION", "DONE", "CANCELLED"] as const;
export const PendingStatusSchema = z.enum(PENDING_STATUSES);
export type PendingStatus = z.infer<typeof PendingStatusSchema>;

/** Who caused an event. SYSTEM = time-based rules in /api/tick. */
export const ACTORS = ["OWNER", "ACCOUNTANT", "DRIVER", "RECEIVER_REP", "WEIGHBRIDGE", "SYSTEM"] as const;
export const ActorSchema = z.enum(ACTORS);
export type Actor = z.infer<typeof ActorSchema>;

/**
 * Event types. STAGE_CHANGED is written for every stage transition (with fromStage/toStage);
 * the others record things that happen within a stage. Tracking state (toll crossings,
 * missed-checkpoint pings, the one-time owner alert) is derived from these rows.
 */
export const EVENT_TYPES = [
  "TRIP_CREATED",
  "STAGE_CHANGED",
  "TRUCK_ASSIGNED",
  "BILL_CREATED",
  "BILL_EDITED",
  "BILL_APPROVED",
  "BILL_REJECTED",
  "DISPATCH_BLOCKED",
  "TOLL_CROSSED",
  "LOCATION_UPDATED",
  "CHECKPOINT_MISSED",
  "DRIVER_PINGED",
  "OWNER_ALERTED",
  "AUTO_RUN_STARTED",
  "ARRIVED_AT_WEIGHBRIDGE",
  "WEIGHT_REPORTED",
  "WEIGHT_MISMATCH",
  "DELIVERY_CONFIRMED",
  "MESSAGE_SKIPPED",
] as const;
export const EventTypeSchema = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventTypeSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Master data (section 7). `nameHi` is the Devanagari name used in Hindi messages,
// written the way the owner says it (e.g. customer "शर्मा जी", site "कोलार रोड").
// ─────────────────────────────────────────────────────────────────────────────

export const BusinessSchema = z.object({
  name: z.string().min(1),
  gstin: GstinSchema,
  address: z.string().min(1),
  stateCode: StateCodeSchema,
  invoicePrefix: z.string().regex(/^[A-Z0-9]{1,10}$/),
  phone: PhoneSchema,
});
export type Business = z.infer<typeof BusinessSchema>;

export const CustomerSchema = z.object({
  id: CustomerIdSchema,
  name: z.string().min(1),
  nameHi: z.string().min(1),
  aliases: AliasesSchema,
  gstin: GstinSchema.nullable(),
  mainPhone: PhoneSchema,
  defaultRepName: z.string().min(1),
  /** Devanagari form for Hindi messages ("विनोद शर्मा"); falls back to defaultRepName. */
  defaultRepNameHi: z.string().min(1).nullable(),
  defaultRepPhone: PhoneSchema,
});
export type Customer = z.infer<typeof CustomerSchema>;

export const SiteSchema = z.object({
  id: SiteIdSchema,
  customerId: CustomerIdSchema,
  name: z.string().min(1),
  nameHi: z.string().min(1),
  aliases: AliasesSchema,
  address: z.string().min(1),
  pin: PinSchema,
  stateCode: StateCodeSchema,
  /** null → use the customer's defaultRepName/defaultRepPhone. */
  repName: z.string().min(1).nullable(),
  /** Devanagari form for Hindi messages ("अनिल तिवारी"); falls back to repName. */
  repNameHi: z.string().min(1).nullable(),
  repPhone: PhoneSchema.nullable(),
  weighbridgeId: WeighbridgeIdSchema.nullable(),
  routeId: RouteIdSchema.nullable(),
});
export type Site = z.infer<typeof SiteSchema>;

export const DriverSchema = z.object({
  id: DriverIdSchema,
  name: z.string().min(1),
  nameHi: z.string().min(1),
  aliases: AliasesSchema,
  phone: PhoneSchema,
});
export type Driver = z.infer<typeof DriverSchema>;

export const TruckSchema = z.object({
  id: TruckIdSchema,
  /** Canonical: no spaces, uppercase, e.g. "MP20GA3333". */
  regNumber: z.string().regex(/^[A-Z]{2}\d{2}[A-Z]{0,3}\d{1,4}$/),
  /** As printed, e.g. "MP 20 GA 3333". */
  display: z.string().min(1),
  /** State + RTO, e.g. "MP20". */
  rto: z.string().regex(/^[A-Z]{2}\d{2}$/),
  /** Last four digits, e.g. "3333". */
  last4: z.string().regex(/^\d{1,4}$/),
  defaultDriverId: DriverIdSchema.nullable(),
});
export type Truck = z.infer<typeof TruckSchema>;

export const MaterialSchema = z.object({
  id: MaterialIdSchema,
  /** e.g. "70 mm gitti", "Stone dust". */
  name: z.string().min(1),
  /** e.g. "70 mm गिट्टी", "स्टोन डस्ट". */
  nameHi: z.string().min(1),
  /** null for stone dust. */
  sizeMm: z.number().int().positive().nullable(),
  aliases: AliasesSchema,
  hsn: z.string().regex(/^\d{4,8}$/),
  /** Percent, e.g. 5. */
  gstRate: z.number().nonnegative(),
});
export type Material = z.infer<typeof MaterialSchema>;

export const WeighbridgeSchema = z.object({
  id: WeighbridgeIdSchema,
  name: z.string().min(1),
  operatorName: z.string().min(1),
  /** Devanagari, for Hindi messages: "बबलू खान". */
  operatorNameHi: z.string().min(1),
  operatorPhone: PhoneSchema,
  nearSiteIds: z.array(SiteIdSchema),
});
export type Weighbridge = z.infer<typeof WeighbridgeSchema>;

export const TollPointSchema = z.object({
  name: z.string().min(1),
  /** Devanagari, for messages: "सोनकच्छ". */
  nameHi: z.string().min(1),
  /** Extra spellings for matching driver replies ("Sonkatch nikal gaye"). */
  aliases: AliasesSchema,
  /** Demo minutes after dispatch (scaled by DEMO_TIME_SCALE). */
  minutesFromDispatch: z.number().int().positive(),
});
export type TollPoint = z.infer<typeof TollPointSchema>;

export const RouteSchema = z.object({
  id: RouteIdSchema,
  name: z.string().min(1),
  /** Ordered by minutesFromDispatch. */
  tollPoints: z.array(TollPointSchema).min(1),
  /** Demo minutes from dispatch to the weighbridge near the site. */
  totalMinutes: z.number().int().positive(),
});
export type Route = z.infer<typeof RouteSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Transactional data (section 7)
// ─────────────────────────────────────────────────────────────────────────────

export const TripSchema = z.object({
  id: TripIdSchema,
  customerId: CustomerIdSchema,
  siteId: SiteIdSchema,
  materialId: MaterialIdSchema,
  quantityTons: TonsSchema,
  expectedAt: IsoDateTimeSchema.nullable(),
  truckId: TruckIdSchema.nullable(),
  driverId: DriverIdSchema.nullable(),
  stage: TripStageSchema,
  /** Human-readable, e.g. "Sonkatch toll". */
  lastLocation: z.string().nullable(),
  eta: IsoDateTimeSchema.nullable(),
  weighbridgeWeightTons: TonsSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Trip = z.infer<typeof TripSchema>;

export const BillSchema = z.object({
  id: BillIdSchema,
  tripId: TripIdSchema,
  /**
   * `{prefix}/{FY}/{0001}`, e.g. "GKH/2026-27/0001". Assigned at APPROVAL from invoice_counters,
   * so numbers are sequential per FY with no gaps from rejected drafts. null while DRAFT or
   * REJECTED (show "DRAFT").
   */
  invoiceNumber: z.string().min(1).nullable(),
  quantityTons: TonsSchema,
  ratePerTon: RupeesSchema,
  taxableValue: RupeesSchema,
  cgst: RupeesSchema,
  sgst: RupeesSchema,
  /**
   * Place of supply = the delivery site's state_code. Equal to the business state_code ("23")
   * → CGST 2.5% + SGST 2.5%; otherwise IGST 5%. See docs/DECISIONS.md.
   */
  igst: RupeesSchema,
  /** Signed, e.g. +0.50 or -0.25. */
  roundOff: z.number(),
  /** Rounded to the nearest rupee. */
  total: RupeesSchema,
  status: BillStatusSchema,
  approvedBy: ApproverRoleSchema.nullable(),
  approvedAt: IsoDateTimeSchema.nullable(),
  notes: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type Bill = z.infer<typeof BillSchema>;

export const MessageSchema = z.object({
  id: MessageIdSchema,
  tripId: TripIdSchema.nullable(),
  contactRole: ContactRoleSchema,
  /** See ContactRoleSchema for what the id refers to. */
  contactId: z.string().min(1),
  direction: MessageDirectionSchema,
  text: z.string(),
  textLang: TextLangSchema,
  kind: MessageKindSchema,
  /** Set when kind = DOCUMENT, e.g. "/api/bills/bill_1/pdf". */
  documentUrl: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  /** Owner alerts only: the same text in English and Hinglish, for the UI language switch. */
  textEn: z.string().nullable().optional(),
  textHinglish: z.string().nullable().optional(),
});
export type Message = z.infer<typeof MessageSchema>;

/** Owner Console alerts are OWNER-role messages (weight mismatch, missed checkpoint, …). */
export type Alert = Message & { contactRole: "OWNER" };

export const TripEventSchema = z.object({
  id: EventIdSchema,
  tripId: TripIdSchema,
  type: EventTypeSchema,
  /** Set for STAGE_CHANGED. */
  fromStage: TripStageSchema.nullable(),
  toStage: TripStageSchema.nullable(),
  payload: z.record(z.string(), z.unknown()),
  actor: ActorSchema,
  createdAt: IsoDateTimeSchema,
});
export type TripEvent = z.infer<typeof TripEventSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Parser (section 8)
// ─────────────────────────────────────────────────────────────────────────────

export const INTENTS = [
  "CREATE_ORDER",
  "ASSIGN_TRUCK",
  "CREATE_BILL",
  "APPROVE_BILL",
  "DISPATCH",
  "STATUS_QUERY",
  "REPORT_WEIGHT",
  "CONFIRM_DELIVERY",
  "CONFIRM",
  "CANCEL",
  "CLARIFICATION_ANSWER",
  "UNKNOWN",
] as const;
export const IntentSchema = z.enum(INTENTS);
export type Intent = z.infer<typeof IntentSchema>;

/** Every field a command can carry. All optional; `missing` lists the required ones not found. */
export const CommandFieldsSchema = z.object({
  customerId: CustomerIdSchema.optional(),
  siteId: SiteIdSchema.optional(),
  materialId: MaterialIdSchema.optional(),
  quantityTons: TonsSchema.optional(),
  ratePerTon: RupeesSchema.optional(),
  /** ISO UTC, computed from Asia/Kolkata time words ("kal subah" → tomorrow 09:00 IST). */
  expectedAt: IsoDateTimeSchema.optional(),
  truckId: TruckIdSchema.optional(),
  driverId: DriverIdSchema.optional(),
  weightTons: TonsSchema.optional(),
  /** Trip the command applies to, when resolved (from chat context or truck number). */
  tripId: TripIdSchema.optional(),
});
export type CommandFields = z.infer<typeof CommandFieldsSchema>;
export type CommandField = keyof CommandFields;
export const COMMAND_FIELD_NAMES = Object.keys(CommandFieldsSchema.shape) as CommandField[];
export const CommandFieldNameSchema = z.enum(COMMAND_FIELD_NAMES as [CommandField, ...CommandField[]]);

/**
 * Order in which missing fields are asked about (section 8.5):
 * customer → site → material → quantity → rate (bills) → truck → driver (loading).
 */
export const CLARIFICATION_PRIORITY: readonly CommandField[] = [
  "customerId",
  "siteId",
  "materialId",
  "quantityTons",
  "ratePerTon",
  "truckId",
  "driverId",
  "tripId",
  "weightTons",
];

/** How a spoken word was resolved, for "you said 'Rames' → Ramesh Yadav" on the card. */
export const EntityMatchSchema = z.object({
  field: CommandFieldNameSchema,
  /** The words as heard. */
  heard: z.string(),
  resolvedId: z.string(),
  resolvedName: z.string(),
  /** false when found by fuzzy matching — the card highlights the correction. */
  exact: z.boolean(),
});
export type EntityMatch = z.infer<typeof EntityMatchSchema>;

export const ParsedCommandSchema = z.object({
  intent: IntentSchema,
  /**
   * Intents executed after `intent` in the same confirmation. A combined sentence
   * ("Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh") is
   * intent CREATE_ORDER + alsoIntents ["ASSIGN_TRUCK"].
   */
  alsoIntents: z.array(IntentSchema).optional(),
  fields: CommandFieldsSchema,
  /** Ambiguous matches, e.g. { driverId: ["drv_1", "drv_2"] }. */
  candidates: z.record(z.string(), z.array(z.string())).optional(),
  /** Required fields not found, as CommandField names. */
  missing: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  /** Normalised transcript shown to the user. */
  heard: z.string(),
  matches: z.array(EntityMatchSchema).optional(),
  /** Partial voice confirmation: "receiver ko mat bhejo" → ["RECEIVER_REP"]. */
  skipContactRoles: z.array(ContactRoleSchema).optional(),
  /**
   * Things named in full that do not exist, e.g. a complete truck number "MP 20 9999" that
   * matches no truck. The API answers "यह गाड़ी लिस्ट में नहीं है" instead of asking "which truck?".
   */
  unknownEntities: z.array(z.object({ field: CommandFieldNameSchema, heard: z.string() })).optional(),
});
export type ParsedCommand = z.infer<typeof ParsedCommandSchema>;

/** A chat in the simulator: which contact is speaking. */
export const ChatContextSchema = z.object({
  contactRole: ChatRoleSchema,
  contactId: z.string().min(1),
});
export type ChatContext = z.infer<typeof ChatContextSchema>;

/** Where a command came from: the Owner Console, or a simulator chat. */
export const CommandSourceSchema = z.union([z.literal("OWNER"), ChatContextSchema]);
export type CommandSource = z.infer<typeof CommandSourceSchema>;

export const ClarificationOptionSchema = z.object({
  /** The value chosen, e.g. "drv_1". */
  id: z.string(),
  label: z.string(),
  labelHi: z.string(),
});
export type ClarificationOption = z.infer<typeof ClarificationOptionSchema>;

/** One question at a time (section 8.5). Spoken aloud (questionHi) and shown as text. */
export const ClarificationSchema = z.object({
  kind: z.enum(["AMBIGUOUS", "MISSING", "WHICH_TRIP"]),
  field: CommandFieldNameSchema,
  /** Devanagari, spoken with browser TTS: "रमेश यादव या रमेश पटेल?" */
  questionHi: z.string(),
  questionEn: z.string(),
  questionHinglish: z.string().optional(),
  /** Choices in order, so "pehla"/"doosra" can pick by position. Empty for free answers. */
  options: z.array(ClarificationOptionSchema),
});
export type Clarification = z.infer<typeof ClarificationSchema>;

/** All master data, loaded once per request and given to the parser. */
export type Catalog = {
  business: Business;
  customers: Customer[];
  sites: Site[];
  drivers: Driver[];
  trucks: Truck[];
  materials: Material[];
  weighbridges: Weighbridge[];
  routes: Route[];
};

export type ParseContext = {
  source: CommandSource;
  /** The open pending command (clarification or confirmation), if any. */
  pending: PendingCommand | null;
  /** ISO UTC "now", injectable for tests (time words are relative to it, in Asia/Kolkata). */
  now: string;
  catalog: Catalog;
  /** Trips not DELIVERED/CANCELLED, for resolving "maal mil gaya", busy trucks, etc. */
  activeTrips: Trip[];
};

/** Both parsers (lib/parser/rules.ts, lib/parser/llm.ts) implement this. */
export type CommandParser = (text: string, context: ParseContext) => Promise<ParsedCommand>;

// ─────────────────────────────────────────────────────────────────────────────
// Confirmation card (section 8.6)
// ─────────────────────────────────────────────────────────────────────────────

/** A message that will be sent on confirm. The owner can untick it. */
export const PlannedMessageSchema = z.object({
  /** Stable within one card; sent back in ConfirmBody.skipMessages to skip it. */
  key: z.string().min(1),
  contactRole: ContactRoleSchema,
  contactId: z.string().min(1),
  contactName: z.string(),
  contactPhone: z.string().nullable(),
  text: z.string(),
  textLang: TextLangSchema,
  kind: MessageKindSchema,
  documentUrl: z.string().nullable(),
  /** false when unticked (checkbox or "receiver ko mat bhejo"). */
  selected: z.boolean(),
});
export type PlannedMessage = z.infer<typeof PlannedMessageSchema>;

export const CardFieldSchema = z.object({
  field: z.string(),
  label: z.string(),
  labelHi: z.string(),
  labelHinglish: z.string().optional(),
  /** Resolved value as shown, e.g. "Ramesh Yadav", "30 ton", "30 Nov, 9:00 am". */
  value: z.string(),
  /** Set when the value itself reads differently per language (dates, notes). */
  valueHi: z.string().optional(),
  valueHinglish: z.string().optional(),
  /** Set when the heard words differ from the resolved name: "Rames". */
  heard: z.string().optional(),
});
export type CardField = z.infer<typeof CardFieldSchema>;

export const ConfirmationCardSchema = z.object({
  pendingId: PendingCommandIdSchema,
  intent: IntentSchema,
  alsoIntents: z.array(IntentSchema),
  /** One-line summary, e.g. "शर्मा जी — कोलार रोड, 70 mm गिट्टी 30 टन". */
  titleHi: z.string(),
  titleEn: z.string(),
  titleHinglish: z.string().optional(),
  fields: z.array(CardFieldSchema),
  messages: z.array(PlannedMessageSchema),
  /** Non-blocking notes, e.g. "e-way bill needed (value above ₹50,000)". */
  warnings: z.array(z.string()),
  /** The same warnings in every UI language (same order as `warnings`). */
  warningsI18n: z.array(LocalizedTextSchema).optional(),
  /** Spoken names that were corrected: "आपने 'rames yadav' कहा → Ramesh Yadav". */
  corrections: z.array(z.string()).optional(),
  /** Trip stage after confirming, e.g. "LOADING". */
  stageAfter: TripStageSchema.nullable().optional(),
  heard: z.string(),
});
export type ConfirmationCard = z.infer<typeof ConfirmationCardSchema>;

/**
 * Holds the state between a command and its clarification/confirmation (section 7).
 * At most one AWAITING_* row per source; a new command cancels the old one.
 */
export const PendingCommandSchema = z.object({
  id: PendingCommandIdSchema,
  transcript: z.string(),
  source: CommandSourceSchema,
  parsed: ParsedCommandSchema,
  missingFields: z.array(z.string()),
  clarification: ClarificationSchema.nullable(),
  status: PendingStatusSchema,
  createdAt: IsoDateTimeSchema,
  /** Set while AWAITING_CONFIRMATION (and kept after), so the card survives a reload. */
  card: ConfirmationCardSchema.nullable().optional(),
});
export type PendingCommand = z.infer<typeof PendingCommandSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Joined views for the UI
// ─────────────────────────────────────────────────────────────────────────────

/** Trip with display names joined in, for Track cards and timelines. */
export const TripViewSchema = TripSchema.extend({
  customerName: z.string(),
  customerNameHi: z.string(),
  siteName: z.string(),
  siteNameHi: z.string(),
  materialName: z.string(),
  materialNameHi: z.string(),
  truckDisplay: z.string().nullable(),
  driverName: z.string().nullable(),
  driverNameHi: z.string().nullable(),
  driverPhone: z.string().nullable(),
  /** Effective receiver rep (site rep or customer default). */
  repName: z.string(),
  repNameHi: z.string(),
  /** lastLocation in Devanagari (toll points have Hindi names; anything else is transliterated). */
  lastLocationHi: z.string().nullable(),
  repPhone: z.string(),
  /** Latest bill for the trip, if any. */
  billId: BillIdSchema.nullable(),
  billStatus: BillStatusSchema.nullable(),
  /** Toll points with expected/crossed times, once dispatched (empty before). */
  tolls: z.array(z.object({ name: z.string(), nameHi: z.string(), expectedAt: IsoDateTimeSchema, crossedAt: IsoDateTimeSchema.nullable() })),
  /** "Auto-run trip" is on. */
  autoRun: z.boolean(),
  /** The weighbridge near the site (its operator chat gets the arrival message). */
  weighbridgeId: WeighbridgeIdSchema.nullable(),
  weighbridgeName: z.string().nullable(),
});
export type TripView = z.infer<typeof TripViewSchema>;

/** One simulator chat. */
export const ContactSchema = z.object({
  role: ChatRoleSchema,
  /** See ContactRoleSchema for what the id refers to. */
  id: z.string().min(1),
  name: z.string(),
  phone: z.string(),
  /** Context line, e.g. "Sharma Constructions — Kolar Road" for a receiver rep. */
  subtitle: z.string(),
});
export type Contact = z.infer<typeof ContactSchema>;

export const CustomerWithSitesSchema = CustomerSchema.extend({
  sites: z.array(SiteSchema),
});
export type CustomerWithSites = z.infer<typeof CustomerWithSitesSchema>;

export const CapabilitiesSchema = z.object({
  /** Speech → text happens on the device (Wispr Flow app or browser); no speech API. */
  voiceInput: z.literal("WISPR_FLOW_AND_BROWSER"),
  /** Offline rule parser (section 8); no AI parser is built, so no keys are ever needed. */
  parser: z.literal("RULES"),
  voiceOutput: z.literal("BROWSER"),
  demoTimeScale: z.number().positive(),
});
export type Capabilities = z.infer<typeof CapabilitiesSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// API (section 16). Every route returns ApiResponse<T>: { ok: true, data } | { ok: false, error }.
// ─────────────────────────────────────────────────────────────────────────────

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "INVALID_TRANSITION",
  "BILL_NOT_APPROVED",
  "BILL_ALREADY_APPROVED",
  "TRUCK_BUSY",
  "PENDING_NOT_ACTIVE",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  /** Devanagari version for the owner, e.g. "बिल अभी अप्रूव नहीं हुआ है". */
  messageHi: z.string().optional(),
  messageHinglish: z.string().optional(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = { ok: false; error: ApiError };
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/** Schema for ApiResponse<T>, for validating responses in the client or tests. */
export const apiResponseSchema = <T extends z.ZodType>(data: T) =>
  z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), data }),
    z.object({ ok: z.literal(false), error: ApiErrorSchema }),
  ]);

// POST /api/command ------------------------------------------------------------

export const CommandBodySchema = z.object({
  text: z.string().max(2000),
  source: CommandSourceSchema.default("OWNER"),
});
export type CommandBody = z.infer<typeof CommandBodySchema>;

/**
 * Result of POST /api/command. It never executes side effects (section 16):
 * - CONFIRMATION     a card awaiting Confirm / Edit / Cancel (also returned, updated, after a
 *                    partial voice confirmation such as "receiver ko mat bhejo")
 * - CLARIFICATION    one question to answer next
 * - CONFIRM_PENDING  the utterance was "haan bhej do": the client calls
 *                    POST /api/command/{pendingId}/confirm
 * - CANCEL_PENDING   the utterance was "rehne do": the client calls …/cancel
 * - INFO             an answer with no side effects (STATUS_QUERY)
 * - BLOCKED          a rule refused the command (e.g. dispatch before bill approval); nothing done
 * - NO_ACTION        noise, empty text, or nothing pending (section 9.4)
 */
export const CommandResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("CONFIRMATION"),
    pending: PendingCommandSchema,
    card: ConfirmationCardSchema,
  }),
  z.object({
    kind: z.literal("CLARIFICATION"),
    pending: PendingCommandSchema,
    clarification: ClarificationSchema,
  }),
  z.object({ kind: z.literal("CONFIRM_PENDING"), pendingId: PendingCommandIdSchema, heard: z.string() }),
  z.object({ kind: z.literal("CANCEL_PENDING"), pendingId: PendingCommandIdSchema, heard: z.string() }),
  z.object({
    kind: z.literal("INFO"),
    textHi: z.string(),
    textEn: z.string(),
    textHinglish: z.string().optional(),
    tripId: TripIdSchema.nullable(),
    heard: z.string(),
  }),
  z.object({
    kind: z.literal("BLOCKED"),
    code: ErrorCodeSchema,
    messageHi: z.string(),
    messageEn: z.string(),
    messageHinglish: z.string().optional(),
    heard: z.string(),
  }),
  z.object({
    kind: z.literal("NO_ACTION"),
    reason: z.enum(["EMPTY", "NOISE", "NO_ENTITY", "NOTHING_PENDING", "UNKNOWN_INTENT"]),
    /** "आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए" */
    messageHi: z.string(),
    messageEn: z.string(),
    messageHinglish: z.string().optional(),
    heard: z.string(),
  }),
]);
export type CommandResult = z.infer<typeof CommandResultSchema>;

// POST /api/command/[id]/confirm · /cancel ----------------------------------------

export const ConfirmBodySchema = z.object({
  /** PlannedMessage.key values to skip. */
  skipMessages: z.array(z.string()).optional(),
});
export type ConfirmBody = z.infer<typeof ConfirmBodySchema>;

/** What a confirmed command (or a button action) changed. */
export const ExecutionResultSchema = z.object({
  trips: z.array(TripSchema),
  bills: z.array(BillSchema),
  /** Messages actually sent (skipped ones excluded). */
  messages: z.array(MessageSchema),
  events: z.array(TripEventSchema),
  /** Short confirmation for the owner, e.g. "ऑर्डर बन गया". */
  noticeHi: z.string(),
  noticeEn: z.string(),
  noticeHinglish: z.string().optional(),
  /** Stage of the affected trip after execution. */
  stage: TripStageSchema.nullable().optional(),
});
export type ExecutionResult = z.infer<typeof ExecutionResultSchema>;

export const CancelResultSchema = z.object({ pending: PendingCommandSchema });
export type CancelResult = z.infer<typeof CancelResultSchema>;

// GET /api/dictionary-words ---------------------------------------------------------

export const DictionaryWordsSchema = z.object({
  words: z.array(z.string()),
  /** words joined with "\n", ready for the clipboard. */
  text: z.string(),
});
export type DictionaryWords = z.infer<typeof DictionaryWordsSchema>;

// GET /api/state?since= ---------------------------------------------------------------

export const StateQuerySchema = z.object({
  /** ISO UTC; messages and events created after it are returned. Omit for everything. */
  since: IsoDateTimeSchema.optional(),
});
export type StateQuery = z.infer<typeof StateQuerySchema>;

export const StateResponseSchema = z.object({
  /** Server time; pass back as `since` on the next poll. */
  now: IsoDateTimeSchema,
  /** Same as `now` (named for clarity in the client). */
  serverTime: IsoDateTimeSchema,
  /** All trips (newest first). */
  trips: z.array(TripViewSchema),
  /** All bills (newest first). */
  bills: z.array(BillSchema),
  /** Recent OWNER messages (newest first). */
  alerts: z.array(MessageSchema),
  /** Messages created after `since` (all when omitted), oldest first. */
  messages: z.array(MessageSchema),
  /** Events created after `since` (all when omitted), oldest first. */
  events: z.array(TripEventSchema),
  /** The open owner pending command, if any (to restore the card after a reload). */
  pending: PendingCommandSchema.nullable(),
  /** Every open pending command (owner and simulator chats). */
  pendingBySource: z.array(PendingCommandSchema),
  contacts: z.array(ContactSchema),
  /** The same contacts grouped by chat role, for the simulator's chat list. */
  contactsByRole: z.record(ChatRoleSchema, z.array(ContactSchema)),
  capabilities: CapabilitiesSchema,
});
export type StateResponse = z.infer<typeof StateResponseSchema>;

// POST /api/tick ------------------------------------------------------------------------

export const TickResultSchema = z.object({
  now: IsoDateTimeSchema,
  messages: z.array(MessageSchema),
  events: z.array(TripEventSchema),
});
export type TickResult = z.infer<typeof TickResultSchema>;

// POST /api/bills/[id]/approve · /edit · /reject ----------------------------------------

export const ApproveBillBodySchema = z.object({ approvedBy: ApproverRoleSchema });
export type ApproveBillBody = z.infer<typeof ApproveBillBodySchema>;

export const EditBillBodySchema = z
  .object({
    quantityTons: TonsSchema.optional(),
    ratePerTon: RupeesSchema.optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((b) => b.quantityTons !== undefined || b.ratePerTon !== undefined || b.notes !== undefined, {
    message: "nothing to change",
  });
export type EditBillBody = z.infer<typeof EditBillBodySchema>;

export const RejectBillBodySchema = z.object({
  note: z.string().min(1).max(500),
  rejectedBy: ApproverRoleSchema.default("ACCOUNTANT"),
});
export type RejectBillBody = z.infer<typeof RejectBillBodySchema>;

/** Bill + trip after a bill action (trip stage may change: approve → BILLED, reject → LOADING). */
export const BillActionResultSchema = z.object({
  bill: BillSchema,
  trip: TripSchema,
  messages: z.array(MessageSchema),
});
export type BillActionResult = z.infer<typeof BillActionResultSchema>;

// POST /api/trips/[id]/dispatch · /toll · /arrive -------------------------------------------

export const TripActionBodySchema = z.object({
  actor: ActorSchema.default("OWNER"),
});
export type TripActionBody = z.infer<typeof TripActionBodySchema>;

/** POST /api/trips/[id]/autorun { on } — start or stop "Auto-run trip". */
export const AutoRunBodySchema = TripActionBodySchema.extend({ on: z.boolean() });
export type AutoRunBody = z.infer<typeof AutoRunBodySchema>;

export const TripActionResultSchema = z.object({
  trip: TripSchema,
  messages: z.array(MessageSchema),
  events: z.array(TripEventSchema),
});
export type TripActionResult = z.infer<typeof TripActionResultSchema>;

// POST /api/simulator/reply ----------------------------------------------------------------

export const SimulatorReplyBodySchema = z.object({
  contactRole: ChatRoleSchema,
  contactId: z.string().min(1),
  text: z.string().max(2000),
});
export type SimulatorReplyBody = z.infer<typeof SimulatorReplyBodySchema>;

export const SimulatorReplyResultSchema = z.object({
  /** The reply stored as an IN message in that chat. */
  inbound: MessageSchema,
  /** How it was understood (e.g. REPORT_WEIGHT → CONFIRMATION card for the owner, or INFO). */
  result: CommandResultSchema,
});
export type SimulatorReplyResult = z.infer<typeof SimulatorReplyResultSchema>;

// GET/POST /api/customers · /api/sites ---------------------------------------------------------

export const NewCustomerBodySchema = z.object({
  name: z.string().min(1).max(100),
  nameHi: z.string().min(1).max(100).optional(),
  aliases: AliasesSchema.default([]),
  gstin: GstinSchema.nullable().default(null),
  mainPhone: PhoneSchema,
  defaultRepName: z.string().min(1).max(100),
  defaultRepNameHi: z.string().min(1).max(100).nullable().default(null),
  defaultRepPhone: PhoneSchema,
});
export type NewCustomerBody = z.infer<typeof NewCustomerBodySchema>;

export const NewSiteBodySchema = z.object({
  customerId: CustomerIdSchema,
  name: z.string().min(1).max(100),
  nameHi: z.string().min(1).max(100).optional(),
  aliases: AliasesSchema.default([]),
  address: z.string().min(1).max(300),
  pin: PinSchema,
  stateCode: StateCodeSchema.default("23"),
  repName: z.string().min(1).max(100).nullable().default(null),
  repNameHi: z.string().min(1).max(100).nullable().default(null),
  repPhone: PhoneSchema.nullable().default(null),
  weighbridgeId: WeighbridgeIdSchema.nullable().default(null),
  routeId: RouteIdSchema.nullable().default(null),
});
export type NewSiteBody = z.infer<typeof NewSiteBodySchema>;

/** POST /api/customers/parse — one spoken sentence → form fields to check before saving. */
export const ContactKindSchema = z.enum(["customer", "site"]);
export type ContactKind = z.infer<typeof ContactKindSchema>;
export const ParseContactBodySchema = z.object({ kind: ContactKindSchema, text: z.string().trim().min(1).max(1000) });
export type ParseContactBody = z.infer<typeof ParseContactBodySchema>;
export const ContactDraftSchema = z.object({
  kind: ContactKindSchema,
  /**
   * Form field → value, same keys as NewCustomerBody / NewSiteBody (aliases comma-joined), plus
   * `sites` for a customer (site names, comma-joined; each is added afterwards with the site form).
   * Only what was heard. A misheard phone or GSTIN is kept as heard so the form can flag it.
   */
  fields: z.record(z.string(), z.string()),
  /** Fields the app worked out rather than heard (Hindi/Roman spelling, state code from PIN). */
  guessed: z.array(z.string()),
  /** Parts of the sentence that filled no field, shown so the owner knows what was not understood. */
  unused: z.array(z.string()),
  heard: z.string(),
});
export type ContactDraft = z.infer<typeof ContactDraftSchema>;

export const SitesQuerySchema = z.object({ customerId: CustomerIdSchema.optional() });
export type SitesQuery = z.infer<typeof SitesQuerySchema>;

// POST /api/demo/reset · GET /api/health --------------------------------------------------------

export const ResetResultSchema = z.object({ resetAt: IsoDateTimeSchema });
export type ResetResult = z.infer<typeof ResetResultSchema>;

export const HealthSchema = z.object({
  status: z.literal("ok"),
  db: z.enum(["ok", "error"]),
});
export type Health = z.infer<typeof HealthSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Seed files (data/*.json). `_note` keys are allowed for human comments.
// ─────────────────────────────────────────────────────────────────────────────

export const SeedSchema = z.object({
  _note: z.string().optional(),
  customers: z.array(CustomerSchema),
  sites: z.array(SiteSchema),
  drivers: z.array(DriverSchema),
  trucks: z.array(TruckSchema),
  materials: z.array(MaterialSchema),
  weighbridges: z.array(WeighbridgeSchema),
  routes: z.array(RouteSchema),
});
export type Seed = z.infer<typeof SeedSchema>;

export const BusinessFileSchema = BusinessSchema.extend({ _note: z.string().optional() });

export const OwnerStyleSchema = z.object({
  _note: z.string().optional(),
  examples: z.array(
    z.object({
      /** Who it is addressed to. */
      to: ContactRoleSchema,
      text: z.string().min(1),
      lang: TextLangSchema,
    }),
  ),
});
export type OwnerStyle = z.infer<typeof OwnerStyleSchema>;
