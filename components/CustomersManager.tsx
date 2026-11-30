"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getJson, postJson } from "@/lib/client/api";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";
import { matchOption, type Option } from "@/lib/parser/choice";
import { LANGUAGE_NAMES } from "@/lib/parser/languages";
import { toCommonScript } from "@/lib/parser/scripts";
import { toDevanagari, toRoman } from "@/lib/parser/translit";
import type { ContactDraft, ContactKind, Customer, CustomerWithSites, Route, Site, Weighbridge } from "@/lib/types";
import { CommandBox } from "./CommandBox";
import { Icon } from "./ui/Icon";

const splitAliases = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const orNull = (s: string | undefined) => (s?.trim() ? s.trim() : null);
const DEVANAGARI = /[ऀ-ॿ]/;

export function CustomersManager({ initial, weighbridges, routes }: { initial: CustomerWithSites[]; weighbridges: Weighbridge[]; routes: Route[] }) {
  const { t } = useLang();
  const [customers, setCustomers] = useState(initial);
  const reload = async () => {
    const res = await getJson<CustomerWithSites[]>("/api/customers");
    if (res.ok) setCustomers(res.data);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_34rem]">
      <section aria-labelledby="cust-list-h" className="order-2 flex flex-col gap-3 xl:order-1">
        <h2 id="cust-list-h" className="font-display text-xl font-bold text-slate">
          {t("cust.list")} <span className="text-base font-semibold text-muted">({customers.length})</span>
        </h2>
        <ul className="flex flex-col gap-3">
          {customers.map((c) => (
            <CustomerCard key={c.id} customer={c} />
          ))}
        </ul>
      </section>
      <div className="order-1 xl:sticky xl:top-20 xl:order-2">
        <AddPanel customers={customers} weighbridges={weighbridges} routes={routes} onAdded={reload} />
      </div>
    </div>
  );
}

/** One customer: name and counts on the closed row; sites and contacts when opened. */
function CustomerCard({ customer: c }: { customer: CustomerWithSites }) {
  const { t, lang } = useLang();
  const name = lang === "hi" ? c.nameHi : c.name;
  return (
    <li>
      <details className="group rounded-2xl border border-line bg-card shadow-sm">
        <summary className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-tint font-display text-lg font-bold text-slate">{c.name.charAt(0)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-lg font-bold">{name}</span>
            <span className="block text-sm text-muted">
              {t("cust.sites", { n: c.sites.length })} · {c.mainPhone}
            </span>
          </span>
          <Icon name="chevron" className="h-5 w-5 text-muted transition-transform group-open:rotate-90" />
        </summary>
        <div className="border-t border-line px-4 pt-3 pb-4">
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="text-muted">{t("cust.main")}</dt>
            <dd>{c.mainPhone}</dd>
            <dt className="text-muted">GSTIN</dt>
            <dd className="tabular-nums">{c.gstin ?? "—"}</dd>
            <dt className="text-muted">{t("cust.defaultRep")}</dt>
            <dd>
              {lang === "hi" && c.defaultRepNameHi ? c.defaultRepNameHi : c.defaultRepName} · {c.defaultRepPhone}
            </dd>
            <dt className="text-muted">{t("cust.aliases")}</dt>
            <dd className="text-muted">{c.aliases.join(", ")}</dd>
          </dl>
          <ul className="mt-3 flex flex-col gap-2">
            {c.sites.map((s) => {
              const hasRep = Boolean(s.repName);
              const rep = hasRep ? (lang === "hi" && s.repNameHi ? s.repNameHi : s.repName) : lang === "hi" && c.defaultRepNameHi ? c.defaultRepNameHi : c.defaultRepName;
              return (
                <li key={s.id} className="rounded-xl bg-surface px-3 py-2">
                  <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
                    <Icon name="pin" className="h-4 w-4 self-center text-road" />
                    {lang === "hi" ? s.nameHi : s.name}
                    <span className={`rounded-full px-2 text-xs font-semibold ${s.stateCode === "23" ? "bg-card text-muted" : "bg-truck-tint text-truck-ink"}`}>
                      {t("cust.state", { code: s.stateCode })}
                    </span>
                  </p>
                  <p className="text-sm text-muted">
                    {s.address} {s.pin}
                  </p>
                  <p className="text-sm">
                    {t("cust.receiver")}: {rep} · {hasRep ? s.repPhone : c.defaultRepPhone} {!hasRep && <span className="text-muted">{t("cust.usesDefault")}</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </details>
    </li>
  );
}

// ── Add by voice ────────────────────────────────────────────────────────────────────────────────

type Field = {
  key: string;
  label: StringKey;
  required?: boolean;
  placeholder?: string;
  /** A choice; shown as a text box with suggestions so it can be dictated into ("Misrod" → Misrod Dharam Kanta). */
  options?: Option[];
  numeric?: boolean;
  /** On leaving this field, fill the Hindi field `hi` (and fix a name typed in Devanagari). */
  hi?: string;
  /** Checked before saving; a misheard value is flagged "Check". */
  format?: Format;
};
type Format = "phone" | "gstin" | "pin";
/** Next step after saving a customer whose sites were named: add each site with the site form. */
type NextSites = { customerId: string; customerName: string; sites: string[] };
type Prefill = { values: Values; note: string; nonce: number };
type Section = { title: StringKey; note?: StringKey; rows: Field[][] };
type Values = Record<string, string>;

const phone10 = (v: string) => {
  const d = v.replace(/\D/g, "");
  return d.length === 10 ? d : d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : null;
};
const FORMAT_OK: Record<Format, (v: string) => boolean> = {
  phone: (v) => phone10(v) !== null,
  gstin: (v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v.replace(/\s/g, "").toUpperCase()),
  pin: (v) => /^\d{6}$/.test(v.replace(/\s/g, "")),
};

/** Shown on screen as "Say this", so anyone can read it out with Wispr Flow (or tap "Use an example"). Every field is in it. */
const EXAMPLES: Record<ContactKind, string> = {
  customer: "Naya customer Gupta Traders, main number 90000 00099, GST 23ABCDE1234F1Z5, receiver Mohan Gupta, unka number 90000 00098, unki sites Mandideep aur Ratibad",
  site: "Sharma ji ki nayi site Mandideep, address Plot 12, Industrial Area, pin 462046, receiver Anil Verma 90000 00097, kanta Misrod wala, route Hoshangabad Road wala",
};

function sectionsFor(kind: ContactKind, customers: CustomerWithSites[], weighbridges: Weighbridge[], routes: Route[], noneLabel: string, chooseLabel: string): Section[] {
  if (kind === "customer") {
    return [
      {
        title: "add.sec.party",
        rows: [
          [{ key: "name", label: "cust.f.name", required: true, placeholder: "Gupta Traders", hi: "nameHi" }, { key: "nameHi", label: "cust.f.nameHi", placeholder: "गुप्ता ट्रेडर्स" }],
          [
            { key: "mainPhone", label: "cust.f.mainPhone", required: true, placeholder: "+91 90000 00099", format: "phone" },
            { key: "gstin", label: "cust.f.gstin", placeholder: "23ABCDE1234F1Z5", format: "gstin" },
          ],
        ],
      },
      {
        title: "add.sec.receiver",
        rows: [
          [{ key: "defaultRepName", label: "cust.f.rep", required: true, placeholder: "Mohan Gupta", hi: "defaultRepNameHi" }, { key: "defaultRepNameHi", label: "cust.f.repHi", placeholder: "मोहन गुप्ता" }],
          [{ key: "defaultRepPhone", label: "cust.f.repPhone", required: true, placeholder: "+91 90000 00098", format: "phone" }],
        ],
      },
      {
        title: "add.sec.extra",
        rows: [[{ key: "sites", label: "cust.f.sites", placeholder: "Kolar, Mandideep" }], [{ key: "aliases", label: "cust.f.aliases", placeholder: "Gupta ji, गुप्ता जी" }]],
      },
    ];
  }
  return [
    {
      title: "add.sec.site",
      rows: [
        [{ key: "customerId", label: "cust.f.customer", required: true, placeholder: "Sharma ji", options: [{ value: "", label: chooseLabel }, ...customers.map((c) => ({ value: c.id, label: c.name, aliases: c.aliases }))] }],
        [{ key: "name", label: "cust.f.siteName", required: true, placeholder: "Mandideep", hi: "nameHi" }, { key: "nameHi", label: "cust.f.siteNameHi", placeholder: "मंडीदीप" }],
        [{ key: "aliases", label: "cust.f.aliases", placeholder: "Mandideep wali, मंडीदीप साइट" }],
      ],
    },
    {
      title: "add.sec.where",
      rows: [
        [{ key: "address", label: "cust.f.address", required: true, placeholder: "Plot 12, Industrial Area" }],
        [{ key: "pin", label: "cust.f.pin", required: true, placeholder: "462046", numeric: true, format: "pin" }, { key: "stateCode", label: "cust.f.stateCode", placeholder: "23", numeric: true }],
      ],
    },
    {
      title: "add.sec.receiver",
      note: "cust.f.siteRepNote",
      rows: [
        [{ key: "repName", label: "cust.f.siteRep", placeholder: "Anil Verma", hi: "repNameHi" }, { key: "repNameHi", label: "cust.f.repHi", placeholder: "अनिल वर्मा" }],
        [{ key: "repPhone", label: "cust.f.siteRepPhone", placeholder: "+91 90000 00097", format: "phone" }],
      ],
    },
    {
      title: "add.sec.delivery",
      rows: [
        [
          { key: "weighbridgeId", label: "cust.f.weighbridge", placeholder: "Misrod", options: [{ value: "", label: noneLabel }, ...weighbridges.map((w) => ({ value: w.id, label: w.name }))] },
          { key: "routeId", label: "cust.f.route", placeholder: "Hoshangabad Road", options: [{ value: "", label: noneLabel }, ...routes.map((r) => ({ value: r.id, label: r.name.replace(/\s+—\s+sample$/, "").replace(/^.*?\bto\s+/i, "") }))] },
        ],
      ],
    },
  ];
}

function useSubmit<T>(onAdded: () => Promise<void>) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { pick } = useLang();
  const submit = async (url: string, body: unknown, done: (v: T) => string) => {
    setBusy(true);
    const res = await postJson<T>(url, body);
    if (res.ok) {
      setStatus({ ok: true, text: done(res.data) });
      await onAdded();
    } else {
      const details = Array.isArray(res.error.details) ? (res.error.details as { path: string; message: string }[]).map((d) => `${d.path}: ${d.message}`).join("; ") : "";
      const msg = pick(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish);
      setStatus({ ok: false, text: `${msg}${details ? ` — ${details}` : ""}` });
    }
    setBusy(false);
    return res.ok ? res.data : null;
  };
  return { status, setStatus, busy, submit };
}

function Status({ status }: { status: { ok: boolean; text: string } | null }) {
  if (!status) return null;
  return (
    <p role="status" className={`rounded-xl px-3 py-2 ${status.ok ? "bg-road-tint text-road-dark" : "bg-danger-tint text-danger"}`}>
      {status.text}
    </p>
  );
}

function AddPanel(props: { customers: CustomerWithSites[]; weighbridges: Weighbridge[]; routes: Route[]; onAdded: () => Promise<void> }) {
  const { t } = useLang();
  const [kind, setKind] = useState<ContactKind>("customer");
  const [next, setNext] = useState<NextSites | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const onSaved = (savedKind: ContactKind, saved: Customer | Site, v: Values) => {
    if (savedKind === "customer") {
      const sites = splitAliases(v.sites ?? "");
      setNext(sites.length ? { customerId: saved.id, customerName: saved.name, sites } : null);
      return;
    }
    // A site from the list was added: take it off.
    setNext((n) => {
      if (!n || n.customerId !== v.customerId) return n;
      const left = n.sites.filter((x) => x.toLowerCase() !== v.name.trim().toLowerCase());
      return left.length ? { ...n, sites: left } : null;
    });
  };
  const startSite = (n: NextSites, site: string) => {
    setKind("site");
    setPrefill({
      values: DEVANAGARI.test(site) ? { customerId: n.customerId, name: toRoman(site), nameHi: site } : { customerId: n.customerId, name: site, nameHi: toDevanagari(site) },
      note: t("add.sitePrefilled", { customer: n.customerName, site }),
      nonce: (prefill?.nonce ?? 0) + 1,
    });
  };
  return (
    <section aria-labelledby="add-h" className="flex flex-col gap-4 overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-slate-tint px-4 py-3">
        <h2 id="add-h" className="flex items-center gap-2 font-display text-xl font-bold text-slate">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate text-white">
            <Icon name="plus" className="h-4 w-4" />
          </span>
          {t("add.title")}
        </h2>
        <div role="radiogroup" aria-label={t("add.mode")} className="flex rounded-xl bg-card p-1 shadow-sm">
          {(["customer", "site"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-10 rounded-lg px-4 font-semibold ${kind === k ? "bg-slate text-white" : "text-muted hover:text-ink"}`}
            >
              {t(k === "customer" ? "add.modeCustomer" : "add.modeSite")}
            </button>
          ))}
        </div>
      </div>
      {next && (
        <div className="mx-4 flex flex-col gap-2 rounded-xl border border-road bg-road-tint px-3 py-3 text-road-dark">
          <p className="font-semibold">{t("add.nextSites", { name: next.customerName })}</p>
          <div className="flex flex-wrap gap-2">
            {next.sites.map((site) => (
              <button
                key={site}
                type="button"
                onClick={() => startSite(next, site)}
                className="flex min-h-10 items-center gap-1.5 rounded-xl bg-road px-3 font-semibold text-white hover:bg-road-dark"
              >
                <Icon name="plus" className="h-4 w-4" />
                {t("add.addSite", { site })}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Both stay mounted so switching tabs keeps what was said. A site picked above remounts the site form, filled in. */}
      <div hidden={kind !== "customer"}>
        <VoiceAdd kind="customer" active={kind === "customer"} {...props} onSaved={onSaved} />
      </div>
      <div hidden={kind !== "site"}>
        <VoiceAdd key={prefill?.nonce ?? 0} kind="site" active={kind === "site"} {...props} onSaved={onSaved} prefill={prefill} />
      </div>
    </section>
  );
}

function VoiceAdd({
  kind,
  active,
  customers,
  weighbridges,
  routes,
  onAdded,
  onSaved,
  prefill = null,
}: {
  kind: ContactKind;
  /** The visible tab: its box is selected so Wispr Flow can type into it straight away. */
  active: boolean;
  customers: CustomerWithSites[];
  weighbridges: Weighbridge[];
  routes: Route[];
  onAdded: () => Promise<void>;
  onSaved: (kind: ContactKind, saved: Customer | Site, values: Values) => void;
  prefill?: Prefill | null;
}) {
  const { t, pick } = useLang();
  const sections = sectionsFor(kind, customers, weighbridges, routes, t("cust.f.none"), t("cust.f.choose"));
  const fields = sections.flatMap((s) => s.rows.flat());
  const empty: Values = Object.fromEntries(fields.map((f) => [f.key, f.key === "stateCode" ? "23" : ""]));

  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // Select the visible box (computers only: on phones it would pop up the keyboard), so Wispr Flow
  // has a field to type into the moment the page opens or the tab changes.
  useEffect(() => {
    if (active && window.matchMedia("(pointer: fine)").matches) box.current?.focus({ preventScroll: true });
  }, [active]);
  const [parsing, setParsing] = useState(false);
  const [open, setOpen] = useState(Boolean(prefill));
  const [values, setValues] = useState<Values>(() => ({ ...empty, ...prefill?.values }));
  const [voiced, setVoiced] = useState<Set<string>>(() => new Set(prefill ? ["customerId", "name"] : []));
  const [guessed, setGuessed] = useState<Set<string>>(() => new Set(prefill ? ["nameHi"] : []));
  const [heard, setHeard] = useState<string | null>(null);
  const [unused, setUnused] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(prefill?.note ?? null);
  const [tried, setTried] = useState(false);
  const { status, setStatus, busy, submit } = useSubmit<Customer | Site>(onAdded);

  const missing = fields.filter((f) => f.required && !values[f.key]?.trim());
  const bad = fields.filter((f) => f.format && values[f.key]?.trim() && !FORMAT_OK[f.format](values[f.key]));
  const showMissing = heard !== null || tried;
  const step = !open ? 0 : missing.length || bad.length ? 1 : 2;

  async function onSpeak(said: string) {
    setParsing(true);
    setStatus(null);
    const res = await postJson<ContactDraft>("/api/customers/parse", { kind, text: said });
    setParsing(false);
    if (!res.ok) {
      setStatus({ ok: false, text: pick(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish) });
      return;
    }
    const got = Object.entries(res.data.fields).filter(([k]) => k in empty);
    if (!got.length) {
      setStatus({ ok: false, text: t("add.nothing") });
      return;
    }
    // Merge: a second sentence only changes the fields it mentions.
    setValues((v) => ({ ...v, ...Object.fromEntries(got) }));
    const g = new Set(res.data.guessed);
    setVoiced((s) => new Set([...[...s].filter((k) => !got.some(([x]) => x === k)), ...got.filter(([k]) => !g.has(k)).map(([k]) => k)]));
    setGuessed((s) => new Set([...[...s].filter((k) => !got.some(([x]) => x === k)), ...got.filter(([k]) => g.has(k)).map(([k]) => k)]));
    setHeard(res.data.heard);
    setUnused(res.data.unused);
    setText("");
    setOpen(true);
  }

  const unmark = (key: string) => {
    setVoiced((s) => (s.has(key) ? new Set([...s].filter((k) => k !== key)) : s));
    setGuessed((s) => (s.has(key) ? new Set([...s].filter((k) => k !== key)) : s));
  };
  const setField = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    unmark(key);
  };
  /** Leaving a field: a 10-digit phone gets the usual "+91 XXXXX XXXXX" form; a name gets its Hindi
   * spelling if empty, and a name typed in Devanagari moves there. */
  const onBlur = (f: Field) => {
    const v = values[f.key]?.trim() ?? "";
    if (!v) return;
    if (f.format === "phone") {
      const d = phone10(v);
      if (d && v !== `+91 ${d.slice(0, 5)} ${d.slice(5)}`) setValues((x) => ({ ...x, [f.key]: `+91 ${d.slice(0, 5)} ${d.slice(5)}` }));
      return;
    }
    if (f.format === "gstin" && v !== v.replace(/\s/g, "").toUpperCase()) {
      setValues((x) => ({ ...x, [f.key]: v.replace(/\s/g, "").toUpperCase() }));
      return;
    }
    if (!f.hi) return;
    // A name typed in Devanagari, or in Gujarati, Tamil, Urdu … (read as Devanagari), moves to the Hindi field.
    const common = toCommonScript(v);
    if (DEVANAGARI.test(common.text)) {
      setValues((x) => ({ ...x, [f.key]: toRoman(common.text), [f.hi!]: x[f.hi!] || common.text }));
      setGuessed((s) => new Set([...s, f.key, ...(common.converted ? [f.hi!] : [])]));
    } else if (!values[f.hi]?.trim()) {
      setValues((x) => ({ ...x, [f.hi!]: toDevanagari(v) }));
      setGuessed((s) => new Set([...s, f.hi!]));
    }
  };

  function reset() {
    setValues(empty);
    setVoiced(new Set());
    setGuessed(new Set());
    setHeard(null);
    setUnused([]);
    setNote(null);
    setTried(false);
    setOpen(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (missing.length || bad.length) return;
    const v = values;
    const body =
      kind === "customer"
        ? {
            name: v.name,
            nameHi: orNull(v.nameHi) ?? undefined,
            aliases: splitAliases(v.aliases),
            gstin: orNull(v.gstin?.toUpperCase()),
            mainPhone: v.mainPhone.trim(),
            defaultRepName: v.defaultRepName,
            defaultRepNameHi: orNull(v.defaultRepNameHi),
            defaultRepPhone: v.defaultRepPhone,
          }
        : {
            customerId: v.customerId,
            name: v.name,
            nameHi: orNull(v.nameHi) ?? undefined,
            aliases: splitAliases(v.aliases),
            address: v.address,
            pin: v.pin.replace(/\s/g, ""),
            stateCode: v.stateCode || "23",
            repName: orNull(v.repName),
            repNameHi: orNull(v.repName) ? orNull(v.repNameHi) : null,
            repPhone: orNull(v.repPhone),
            weighbridgeId: orNull(v.weighbridgeId),
            routeId: orNull(v.routeId),
          };
    const saved = await submit(kind === "customer" ? "/api/customers" : "/api/sites", body, (x) => t("cust.added", { name: x.name }));
    if (saved) {
      onSaved(kind, saved, v);
      reset();
    }
  }

  const labelOf = (f: Field) => t(f.label).replace(/\s*\*$/, "");

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <ol className="grid grid-cols-3 gap-1.5 text-xs font-semibold sm:text-sm">
        {(["add.step1", "add.step2", "add.step3"] as const).map((k, i) => (
          <li
            key={k}
            aria-current={i === step ? "step" : undefined}
            className={`flex min-h-10 items-center gap-2 rounded-lg px-2 ${i === step ? "bg-road text-white" : i < step ? "bg-road-tint text-road-dark" : "bg-surface text-faint"}`}
          >
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.7rem] ${i === step ? "bg-white text-road" : i < step ? "bg-road text-white" : "border border-line"}`}>
              {i < step ? <Icon name="check" className="h-3 w-3" /> : i + 1}
            </span>
            <span className="leading-tight">{t(k)}</span>
          </li>
        ))}
      </ol>

      <CommandBox
        id={`add-${kind}`}
        label={t(kind === "customer" ? "add.speakLabel.customer" : "add.speakLabel.site")}
        hint={
          <>
            {t(kind === "customer" ? "add.sayWhat.customer" : "add.sayWhat.site")}
            <span className="mt-2 block rounded-xl border-l-4 border-truck bg-truck-tint/60 px-3 py-2 text-base text-ink">
              <span className="font-semibold text-truck-ink">{t("add.sayThis")}</span> “{EXAMPLES[kind]}”
            </span>
          </>
        }
        value={text}
        onChange={setText}
        onSubmit={onSpeak}
        busy={parsing}
        rows={3}
        placeholder={t("add.placeholder")}
        textareaRef={box}
        catchStrayPaste={active}
      />
      <div className="-mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setText(EXAMPLES[kind])}
          className="min-h-10 rounded-xl border-2 border-dashed border-road bg-road-tint px-3 text-sm font-semibold text-road-dark hover:border-solid"
        >
          {t("add.fillExample")}
        </button>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-xl px-3 text-sm font-semibold text-slate underline underline-offset-4 hover:text-ink">
            {t("add.manual")}
          </button>
        )}
        {parsing && <span className="text-sm text-muted">{t("add.parsing")}</span>}
      </div>
      <p className="-mt-2 text-sm text-muted">
        {t("add.languages")} <span lang="und">{LANGUAGE_NAMES.join(" · ")}</span>
      </p>
      {!open && <Status status={status} />}

      {open && (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 border-t border-line pt-4">
          {heard !== null && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-truck bg-truck-tint px-3 py-2.5 text-sm text-truck-ink">
              <p>
                <span className="font-semibold">{t("add.heard")}:</span> “{heard}”
              </p>
              <p>{t("add.checkNote")}</p>
              {guessed.size > 0 && <p>{t("add.guessNote")}</p>}
              {unused.length > 0 && <p className="font-semibold">{t("add.unused", { text: unused.map((u) => `“${u}”`).join(", ") })}</p>}
            </div>
          )}
          {note && heard === null && <p className="rounded-xl bg-slate-tint px-3 py-2 text-sm font-semibold text-slate">{note}</p>}
          {showMissing && (
            <p role="status" className={`rounded-xl px-3 py-2 text-sm font-semibold ${missing.length ? "bg-danger-tint text-danger" : "bg-road-tint text-road-dark"}`}>
              {missing.length ? t("add.missing", { list: missing.map(labelOf).join(", ") }) : bad.length ? t("add.invalid", { list: bad.map((f) => `${labelOf(f)} (${t(`add.fmt.${f.format!}`)})`).join(", ") }) : t("add.allFilled")}
            </p>
          )}
          {showMissing && missing.length > 0 && bad.length > 0 && (
            <p role="status" className="-mt-2 rounded-xl bg-danger-tint px-3 py-2 text-sm font-semibold text-danger">
              {t("add.invalid", { list: bad.map((f) => `${labelOf(f)} (${t(`add.fmt.${f.format!}`)})`).join(", ") })}
            </p>
          )}

          {sections.map((sec) => (
            <fieldset key={sec.title} className="flex flex-col gap-2.5">
              <legend className="mb-1 text-sm font-bold tracking-wide text-slate uppercase">{t(sec.title)}</legend>
              {sec.note && <p className="-mt-1 text-sm text-muted">{t(sec.note)}</p>}
              {sec.rows.map((row) => (
                <div key={row.map((f) => f.key).join()} className={`grid gap-2.5 ${row.length > 1 ? "sm:grid-cols-2" : ""}`}>
                  {row.map((f) => (
                    <FieldInput
                      key={f.key}
                      field={f}
                      value={values[f.key] ?? ""}
                      state={
                        (showMissing || voiced.has(f.key)) && bad.includes(f)
                          ? "check"
                          : voiced.has(f.key)
                            ? "voice"
                            : guessed.has(f.key)
                              ? "guess"
                              : showMissing && f.required && !values[f.key]?.trim()
                                ? "missing"
                                : "plain"
                      }
                      onChange={(v) => setField(f.key, v)}
                      onBlur={() => onBlur(f)}
                    />
                  ))}
                </div>
              ))}
            </fieldset>
          ))}

          {heard !== null && <p className="text-sm text-muted">{t("add.speakMore")}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="min-h-12 flex-1 rounded-xl bg-road px-5 text-lg font-bold text-white hover:bg-road-dark disabled:opacity-50">
              {t(kind === "customer" ? "cust.saveCustomer" : "cust.saveSite")}
            </button>
            <button type="button" onClick={reset} className="min-h-12 rounded-xl border-2 border-line px-5 font-semibold hover:border-ink">
              {t("add.clear")}
            </button>
          </div>
          <Status status={status} />
        </form>
      )}
    </div>
  );
}

const FIELD_TONE = {
  voice: "border-truck bg-truck-tint/50",
  guess: "border-dashed border-slate/50 bg-slate-tint/60",
  missing: "border-danger bg-danger-tint/40",
  check: "border-danger bg-danger-tint/40",
  plain: "border-line bg-white",
} as const;

function FieldInput({ field: f, value, state, onChange, onBlur }: { field: Field; value: string; state: keyof typeof FIELD_TONE; onChange: (v: string) => void; onBlur: () => void }) {
  const { t } = useLang();
  const id = `f-${f.key}-${f.options ? "s" : "i"}-${f.label}`;
  const cls = `min-h-12 w-full rounded-xl border-2 px-3 text-lg focus:border-road focus:bg-white focus:outline-none ${FIELD_TONE[state]}`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-semibold">
        {t(f.label)}
        {state === "voice" && <span className="rounded-full bg-truck px-2 text-xs font-bold text-truck-ink">{t("add.tagVoice")}</span>}
        {state === "guess" && <span className="rounded-full bg-slate-tint px-2 text-xs font-bold text-slate">{t("add.tagGuess")}</span>}
        {state === "check" && <span className="rounded-full bg-danger px-2 text-xs font-bold text-white">{t("add.tagCheck")}</span>}
      </label>
      {f.options ? (
        <ChoiceInput id={id} field={f} options={f.options} value={value} onChange={onChange} className={cls} invalid={state === "missing" || state === "check"} />
      ) : (
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => {
            // Dictation tools sometimes put text in without an input event; take what is in the box.
            if (e.currentTarget.value !== value) onChange(e.currentTarget.value);
            onBlur();
          }}
          inputMode={f.numeric ? "numeric" : undefined}
          placeholder={f.placeholder}
          aria-invalid={state === "missing" || state === "check" || undefined}
          aria-required={f.required || undefined}
          className={cls}
        />
      )}
    </div>
  );
}

/** A choice you can type or dictate into (Wispr Flow cannot type into a dropdown), with suggestions. */
function ChoiceInput({ id, field: f, options, value, onChange, className, invalid }: { id: string; field: Field; options: Option[]; value: string; onChange: (v: string) => void; className: string; invalid: boolean }) {
  const { t } = useLang();
  const label = options.find((o) => o.value && o.value === value)?.label ?? "";
  // What is being typed, kept only while it belongs to the current value (a voice fill replaces it).
  const [draft, setDraft] = useState<{ text: string; forValue: string } | null>(null);
  const shown = draft && draft.forValue === value ? draft.text : label;
  const notFound = Boolean(draft && draft.forValue === value && !value && draft.text.trim());
  const take = (text: string) => {
    const v = matchOption(text, options) ?? "";
    setDraft({ text, forValue: v });
    if (v !== value) onChange(v);
  };
  return (
    <>
      <input
        id={id}
        list={`${id}-list`}
        value={shown}
        onChange={(e) => take(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => {
          if (e.currentTarget.value !== shown) take(e.currentTarget.value);
          else if (value) setDraft(null);
        }}
        placeholder={`${t("add.sayOrPick")} ${f.placeholder ?? ""}`.trim()}
        autoComplete="off"
        aria-invalid={invalid || notFound || undefined}
        aria-required={f.required || undefined}
        className={className}
      />
      <datalist id={`${id}-list`}>
        {options
          .filter((o) => o.value)
          .map((o) => (
            <option key={o.value} value={o.label} />
          ))}
      </datalist>
      {notFound && <span className="text-sm font-semibold text-danger">{t("add.notFound")}</span>}
    </>
  );
}
