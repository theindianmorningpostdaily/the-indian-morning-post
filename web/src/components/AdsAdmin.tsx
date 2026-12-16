"use client";
import { useCallback, useEffect, useState } from "react";
import { adsApi, rupees, slotById, SLOTS, type SlotId } from "@/lib/ads";

interface Ad {
  id: string;
  business: string;
  phone: string;
  slot: SlotId;
  days: number;
  amount: number;
  link: string | null;
  image: string;
  utr: string;
  status: "pending" | "live" | "rejected" | "stopped";
  ends_at: string | null;
  created_at: string;
}

interface Data {
  settings: {
    upi_id: string;
    upi_name: string;
    whatsapp: string;
    prices: Partial<Record<SlotId, number>>;
  };
  ads: Ad[];
}

const KEY = "ads-admin";
const field =
  "mt-1 block w-full rounded-md border border-neutral-400 bg-white px-3 py-2 text-base font-normal text-ink dark:border-neutral-600 dark:bg-neutral-900 dark:text-white";
const primary =
  "rounded-md bg-accent px-4 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-60";
const plain =
  "rounded-md border border-neutral-400 px-4 py-2 font-semibold hover:border-accent disabled:opacity-60 dark:border-neutral-600";

const date = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });

const hasTimeLeft = (ad: Ad) => Boolean(ad.ends_at && new Date(ad.ends_at) > new Date());

function statusText(ad: Ad) {
  if (ad.status === "live") {
    return ad.ends_at && hasTimeLeft(ad) ? `Live until ${date(ad.ends_at)}` : "Finished";
  }
  return { pending: "Waiting", rejected: "Rejected", stopped: "Stopped" }[ad.status];
}

export default function AdsAdmin() {
  const [password, setPassword] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const call = useCallback(async (path: string, body: object, pass: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setData(
        await adsApi<Data>(`admin/${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${encodeURIComponent(pass)}`,
          },
          body: JSON.stringify(body),
        })
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  // Stay signed in until the tab is closed.
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      setPassword(saved);
      call("list", {}, saved);
    }
  }, [call]);

  const alert = error && (
    <p
      role="alert"
      className="mt-4 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200"
    >
      {error}
    </p>
  );

  if (!data) {
    return (
      <form
        className="mx-auto max-w-sm py-10"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call("list", {}, password)) sessionStorage.setItem(KEY, password);
        }}
      >
        <h1 className="font-serif text-3xl font-black">Manage ads</h1>
        <label className="mt-6 block font-semibold">
          Password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        {alert}
        <button disabled={busy} className={`${primary} mt-4`}>
          {busy ? "Opening…" : "Open"}
        </button>
      </form>
    );
  }

  const waiting = data.ads.filter((a) => a.status === "pending");
  const others = data.ads.filter((a) => a.status !== "pending");

  async function decide(ad: Ad, action: string, question?: string) {
    if (question && !window.confirm(question)) return;
    const done: Record<string, string> = {
      approve: `${ad.business} is live. Readers see it within a minute or two.`,
      reject: `${ad.business} was rejected.`,
      stop: `${ad.business} was stopped.`,
      resume: `${ad.business} is running again.`,
    };
    if (await call("decide", { id: ad.id, action }, password)) setNotice(done[action]);
  }

  async function saveSettings(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      upi_id: f.get("upi_id"),
      upi_name: f.get("upi_name"),
      whatsapp: f.get("whatsapp"),
      prices: Object.fromEntries(SLOTS.map((s) => [s.id, Number(f.get(s.id) || 0)])),
    };
    if (await call("settings", body, password)) setNotice("Saved.");
  }

  const card = (ad: Ad) => (
    <li key={ad.id} className="rounded-md border border-neutral-300 p-4 dark:border-neutral-700">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={ad.image}
        alt={`Banner from ${ad.business}`}
        loading="lazy"
        className="w-full max-w-xl rounded"
      />
      <p className="mt-3 text-lg font-semibold">{ad.business}</p>
      <p className="text-sm">
        {statusText(ad)} · {slotById(ad.slot).name} · {ad.days}{" "}
        {ad.days === 1 ? "day" : "days"} · Booked {date(ad.created_at)}
      </p>
      <p className="mt-2">
        <strong>{rupees(ad.amount)}</strong> · UTR{" "}
        <strong className="tabular-nums">{ad.utr}</strong> · Code{" "}
        {ad.id.slice(0, 8).toUpperCase()}
      </p>
      <p className="mt-1 break-all text-sm">
        <a
          className="underline"
          href={`https://wa.me/91${ad.phone}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp {ad.phone}
        </a>
        {ad.link && (
          <>
            {" "}· Opens{" "}
            <a
              className="underline"
              href={ad.link}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {ad.link}
            </a>
          </>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {ad.status === "pending" && (
          <>
            <button
              disabled={busy}
              className={primary}
              onClick={() =>
                decide(ad, "approve", `Did you receive ${rupees(ad.amount)} with UTR ${ad.utr}? The ad goes live now.`)
              }
            >
              Confirm and go live
            </button>
            <button
              disabled={busy}
              className={plain}
              onClick={() => decide(ad, "reject", `Reject the ad from ${ad.business}?`)}
            >
              Reject
            </button>
          </>
        )}
        {ad.status === "live" && hasTimeLeft(ad) && (
          <button
            disabled={busy}
            className={plain}
            onClick={() => decide(ad, "stop", `Stop the ad from ${ad.business}?`)}
          >
            Stop
          </button>
        )}
        {ad.status === "stopped" && hasTimeLeft(ad) && (
          <button disabled={busy} className={plain} onClick={() => decide(ad, "resume")}>
            Run again
          </button>
        )}
      </div>
    </li>
  );

  return (
    <div className="mx-auto max-w-3xl py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl font-black">Manage ads</h1>
        <div className="flex gap-3">
          <button disabled={busy} className={plain} onClick={() => call("list", {}, password)}>
            Refresh
          </button>
          <button
            className={plain}
            onClick={() => {
              sessionStorage.removeItem(KEY);
              setPassword("");
              setData(null);
            }}
          >
            Sign out
          </button>
        </div>
      </div>
      {alert}
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-md bg-green-50 p-3 text-green-900 dark:bg-green-950 dark:text-green-100"
        >
          {notice}
        </p>
      )}

      <h2 className="mt-8 font-serif text-xl font-bold">Waiting for you ({waiting.length})</h2>
      {waiting.length ? (
        <>
          <p className="mt-1 text-sm">
            Match the UTR and amount in your UPI app before you confirm.
          </p>
          <ul className="mt-4 space-y-4">{waiting.map(card)}</ul>
        </>
      ) : (
        <p className="mt-2 text-neutral-500">No new ads.</p>
      )}

      <details className="mt-10" open={!data.settings.upi_id}>
        <summary className="cursor-pointer font-serif text-xl font-bold">
          Prices and payment
        </summary>
        <form className="mt-4 space-y-4" onSubmit={saveSettings}>
          <label className="block font-semibold">
            Your UPI ID
            <input
              name="upi_id"
              defaultValue={data.settings.upi_id}
              placeholder="name@okhdfcbank"
              className={field}
            />
          </label>
          <label className="block font-semibold">
            Name on the UPI account
            <input name="upi_name" defaultValue={data.settings.upi_name} className={field} />
          </label>
          <label className="block font-semibold">
            WhatsApp number for new bookings (optional, shown to advertisers)
            <input
              name="whatsapp"
              type="tel"
              defaultValue={data.settings.whatsapp}
              className={field}
            />
          </label>
          <fieldset>
            <legend className="font-semibold">Price per day, in rupees</legend>
            <p className="text-sm">Leave at 0 to stop selling a place.</p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              {SLOTS.map((s) => (
                <label key={s.id} className="block">
                  {s.name}
                  <input
                    name={s.id}
                    type="number"
                    min={0}
                    max={100000}
                    step={1}
                    defaultValue={data.settings.prices[s.id] ?? 0}
                    className={field}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <button disabled={busy} className={primary}>Save</button>
        </form>
      </details>

      <h2 className="mt-10 font-serif text-xl font-bold">Phone alerts</h2>
      <p className="mt-1 text-sm">Get a Telegram message when someone books an ad.</p>
      <button
        disabled={busy}
        className={`${plain} mt-3`}
        onClick={async () => {
          if (await call("test-alert", {}, password)) setNotice("Sent. Check Telegram on your phone.");
        }}
      >
        Send test alert
      </button>

      <h2 className="mt-10 font-serif text-xl font-bold">Earlier ads</h2>
      {others.length ? (
        <ul className="mt-4 space-y-4">{others.map(card)}</ul>
      ) : (
        <p className="mt-2 text-neutral-500">Ads you confirm or reject appear here.</p>
      )}
    </div>
  );
}
