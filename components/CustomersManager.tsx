"use client";

import { useState, type FormEvent } from "react";
import { getJson, postJson } from "@/lib/client/api";
import type { Customer, CustomerWithSites, Route, Site, Weighbridge } from "@/lib/types";

const splitAliases = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const orNull = (s: string) => (s.trim() ? s.trim() : null);

const input = "min-h-11 rounded-lg border border-stone-400 bg-white px-3 text-lg";
const labelCls = "flex flex-col gap-1 text-sm font-semibold";

export function CustomersManager({ initial, weighbridges, routes }: { initial: CustomerWithSites[]; weighbridges: Weighbridge[]; routes: Route[] }) {
  const [customers, setCustomers] = useState(initial);
  const reload = async () => {
    const res = await getJson<CustomerWithSites[]>("/api/customers");
    if (res.ok) setCustomers(res.data);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
      <section aria-labelledby="list-h" className="flex flex-col gap-3">
        <h2 id="list-h" className="text-xl font-bold">
          ग्राहक और साइट · Customers and sites
        </h2>
        {customers.map((c) => (
          <article key={c.id} className="rounded-xl border border-stone-300 bg-white p-4">
            <h3 className="text-lg font-bold">
              {c.name} <span className="font-normal text-stone-600">· {c.nameHi}</span>
            </h3>
            <p className="text-sm text-stone-600">
              Main number {c.mainPhone} · GSTIN {c.gstin ?? "—"} · Default rep {c.defaultRepName}
              {c.defaultRepNameHi ? ` (${c.defaultRepNameHi})` : ""} {c.defaultRepPhone}
            </p>
            <p className="text-sm text-stone-500">Aliases: {c.aliases.join(", ")}</p>
            <ul className="mt-2 divide-y divide-stone-200">
              {c.sites.map((s) => (
                <li key={s.id} className="py-2">
                  <p className="font-semibold">
                    {s.name} · {s.nameHi} <span className="text-sm font-normal text-stone-500">(state {s.stateCode})</span>
                  </p>
                  <p className="text-sm text-stone-600">
                    {s.address} {s.pin}
                  </p>
                  <p className="text-sm">
                    Receiver:{" "}
                    {s.repName ? `${s.repName}${s.repNameHi ? ` (${s.repNameHi})` : ""} ${s.repPhone}` : `${c.defaultRepName} (customer default) ${c.defaultRepPhone}`}
                  </p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>
      <div className="flex flex-col gap-6">
        <AddCustomer onAdded={reload} />
        <AddSite customers={customers} weighbridges={weighbridges} routes={routes} onAdded={reload} />
      </div>
    </div>
  );
}

function useSubmit<T>(onAdded: () => Promise<void>) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (url: string, body: unknown, done: (v: T) => string) => {
    setBusy(true);
    const res = await postJson<T>(url, body);
    if (res.ok) {
      setStatus({ ok: true, text: done(res.data) });
      await onAdded();
    } else {
      const details = Array.isArray(res.error.details) ? (res.error.details as { path: string; message: string }[]).map((d) => `${d.path}: ${d.message}`).join("; ") : "";
      setStatus({ ok: false, text: `${res.error.message}${details ? ` — ${details}` : ""}` });
    }
    setBusy(false);
    return res.ok;
  };
  return { status, busy, submit };
}

function Status({ status }: { status: { ok: boolean; text: string } | null }) {
  if (!status) return null;
  return (
    <p role="status" className={`rounded-lg px-3 py-2 ${status.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>
      {status.text}
    </p>
  );
}

function AddCustomer({ onAdded }: { onAdded: () => Promise<void> }) {
  const empty = { name: "", nameHi: "", aliases: "", gstin: "", mainPhone: "", defaultRepName: "", defaultRepNameHi: "", defaultRepPhone: "" };
  const [f, setF] = useState(empty);
  const { status, busy, submit } = useSubmit<Customer>(onAdded);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await submit(
      "/api/customers",
      {
        name: f.name,
        nameHi: orNull(f.nameHi) ?? undefined,
        aliases: splitAliases(f.aliases),
        gstin: orNull(f.gstin.toUpperCase()),
        mainPhone: f.mainPhone,
        defaultRepName: f.defaultRepName,
        defaultRepNameHi: orNull(f.defaultRepNameHi),
        defaultRepPhone: f.defaultRepPhone,
      },
      (c) => `Added ${c.name} (${c.id})`,
    );
    if (ok) setF(empty);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-stone-300 bg-white p-4">
      <h2 className="text-lg font-bold">नया ग्राहक · Add customer</h2>
      <label className={labelCls}>Name *<input required value={f.name} onChange={set("name")} className={input} placeholder="Gupta Traders" /></label>
      <label className={labelCls}>Name in Hindi (as you say it)<input value={f.nameHi} onChange={set("nameHi")} className={input} placeholder="गुप्ता जी" /></label>
      <label className={labelCls}>Aliases, comma-separated (Roman and Devanagari)<input value={f.aliases} onChange={set("aliases")} className={input} placeholder="Gupta ji, गुप्ता ट्रेडर्स" /></label>
      <label className={labelCls}>GSTIN<input value={f.gstin} onChange={set("gstin")} className={input} placeholder="23ABCDE1234F1Z5" /></label>
      <label className={labelCls}>Main phone *<input required value={f.mainPhone} onChange={set("mainPhone")} className={input} placeholder="+91 90000 00099" /></label>
      <label className={labelCls}>Default receiver rep *<input required value={f.defaultRepName} onChange={set("defaultRepName")} className={input} placeholder="Mohan Gupta" /></label>
      <label className={labelCls}>Rep name in Hindi<input value={f.defaultRepNameHi} onChange={set("defaultRepNameHi")} className={input} placeholder="मोहन गुप्ता" /></label>
      <label className={labelCls}>Rep phone *<input required value={f.defaultRepPhone} onChange={set("defaultRepPhone")} className={input} placeholder="+91 90000 00098" /></label>
      <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-emerald-700 text-lg font-semibold text-white disabled:opacity-50">
        Add customer
      </button>
      <Status status={status} />
    </form>
  );
}

function AddSite({ customers, weighbridges, routes, onAdded }: { customers: CustomerWithSites[]; weighbridges: Weighbridge[]; routes: Route[]; onAdded: () => Promise<void> }) {
  const empty = { customerId: "", name: "", nameHi: "", aliases: "", address: "", pin: "", stateCode: "23", repName: "", repNameHi: "", repPhone: "", weighbridgeId: "", routeId: "" };
  const [f, setF] = useState(empty);
  const { status, busy, submit } = useSubmit<Site>(onAdded);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await submit(
      "/api/sites",
      {
        customerId: f.customerId,
        name: f.name,
        nameHi: orNull(f.nameHi) ?? undefined,
        aliases: splitAliases(f.aliases),
        address: f.address,
        pin: f.pin,
        stateCode: f.stateCode,
        repName: orNull(f.repName),
        repNameHi: orNull(f.repNameHi),
        repPhone: orNull(f.repPhone),
        weighbridgeId: orNull(f.weighbridgeId),
        routeId: orNull(f.routeId),
      },
      (s) => `Added site ${s.name} (${s.id})`,
    );
    if (ok) setF({ ...empty, customerId: f.customerId });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-stone-300 bg-white p-4">
      <h2 className="text-lg font-bold">नई साइट · Add site</h2>
      <label className={labelCls}>
        Customer *
        <select required value={f.customerId} onChange={set("customerId")} className={input}>
          <option value="">Choose…</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>Site name *<input required value={f.name} onChange={set("name")} className={input} placeholder="Mandideep" /></label>
      <label className={labelCls}>Site name in Hindi<input value={f.nameHi} onChange={set("nameHi")} className={input} placeholder="मंडीदीप" /></label>
      <label className={labelCls}>Aliases, comma-separated<input value={f.aliases} onChange={set("aliases")} className={input} placeholder="Mandideep wali, मंडीदीप साइट" /></label>
      <label className={labelCls}>Address *<input required value={f.address} onChange={set("address")} className={input} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className={labelCls}>PIN *<input required inputMode="numeric" value={f.pin} onChange={set("pin")} className={input} placeholder="462046" /></label>
        <label className={labelCls}>State code<input value={f.stateCode} onChange={set("stateCode")} className={input} placeholder="23" /></label>
      </div>
      <p className="text-sm text-stone-600">Receiver rep (leave empty to use the customer&apos;s default rep):</p>
      <label className={labelCls}>Rep name<input value={f.repName} onChange={set("repName")} className={input} /></label>
      <label className={labelCls}>Rep name in Hindi<input value={f.repNameHi} onChange={set("repNameHi")} className={input} /></label>
      <label className={labelCls}>Rep phone<input value={f.repPhone} onChange={set("repPhone")} className={input} /></label>
      <label className={labelCls}>
        Weighbridge near the site
        <select value={f.weighbridgeId} onChange={set("weighbridgeId")} className={input}>
          <option value="">None</option>
          {weighbridges.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Route from the plant
        <select value={f.routeId} onChange={set("routeId")} className={input}>
          <option value="">None</option>
          {routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-emerald-700 text-lg font-semibold text-white disabled:opacity-50">
        Add site
      </button>
      <Status status={status} />
    </form>
  );
}
