"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  adsApi, DAY_OPTIONS, fitBanner, rupees, slotById, SLOTS,
  type AdsConfig, type SlotId,
} from "@/lib/ads";

const CONTACT_EMAIL = "theindianmorningpostdaily@gmail.com";

const field =
  "mt-1 block w-full rounded-md border border-neutral-400 bg-white px-3 py-2.5 text-base font-normal text-ink dark:border-neutral-600 dark:bg-neutral-900 dark:text-white";
const choice =
  "cursor-pointer rounded-md border has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";
const picked =
  "border-accent bg-red-50 ring-1 ring-accent dark:border-accent-dark dark:bg-red-950/40 dark:ring-accent-dark";
const unpicked = "border-neutral-300 hover:border-neutral-500 dark:border-neutral-700";
const hint = "mt-1 block text-sm font-normal text-neutral-600 dark:text-neutral-400";

const dayText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Small page drawing with the chosen place filled in. */
function PagePicture({ slot }: { slot: SlotId }) {
  const ad = (id: SlotId, h = "h-1.5") =>
    id === slot && <span className={`block rounded-sm bg-accent dark:bg-accent-dark ${h}`} />;
  const line = <span className="block h-1 rounded-sm bg-neutral-300 dark:bg-neutral-600" />;
  return (
    <span
      aria-hidden
      className="block w-12 shrink-0 space-y-1 self-start rounded border border-neutral-300 bg-white p-1 dark:border-neutral-600 dark:bg-neutral-900"
    >
      <span className="block h-1.5 rounded-sm bg-neutral-500" />
      {ad("top")}
      {line}
      {line}
      {ad("home")}
      {ad("article", "h-3")}
      {line}
      {line}
      {ad("bottom")}
    </span>
  );
}

function Step({ n, title, titleHi, children }: {
  n: number;
  title: string;
  titleHi: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 font-serif text-xl font-bold">
        {n}. {title}{" "}
        <span lang="hi" className="font-sans text-base font-normal text-neutral-500">
          {titleHi}
        </span>
      </h2>
      {children}
    </section>
  );
}

export default function AdBookingForm() {
  const [config, setConfig] = useState<AdsConfig | null>(null);
  const [slotId, setSlotId] = useState<SlotId>("top");
  const [days, setDays] = useState(7);
  const [file, setFile] = useState<File | null>(null);
  const [banner, setBanner] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [booking, setBooking] = useState<{ code: string; business: string } | null>(null);

  useEffect(() => {
    adsApi<AdsConfig>("config")
      .then((c) => {
        setConfig(c);
        const first = SLOTS.find((s) => c.prices?.[s.id]);
        if (first) setSlotId(first.id);
      })
      .catch(() => setConfig({ open: false }));
  }, []);

  // Re-fit the banner whenever the picture or the place changes.
  useEffect(() => {
    if (!file) return;
    let active = true;
    let url = "";
    setBanner(null);
    setBannerError("");
    fitBanner(file, slotById(slotId))
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setBanner(blob);
        setPreview(url);
      })
      .catch((e: Error) => {
        if (!active) return;
        setPreview("");
        setBannerError(e.message);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, slotId]);

  const price = config?.prices?.[slotId] ?? 0;
  const amount = price * days;
  const upiLink = config?.upiId
    ? `upi://pay?pa=${encodeURIComponent(config.upiId)}&pn=${encodeURIComponent(
        config.upiName || "The Indian Morning Post"
      )}&am=${amount}.00&cu=INR&tn=Advertisement`
    : "";

  useEffect(() => {
    if (!upiLink) return;
    let active = true;
    QRCode.toDataURL(upiLink, { width: 440, margin: 2 }).then(
      (image) => active && setQr(image),
      () => active && setQr("")
    );
    return () => {
      active = false;
    };
  }, [upiLink]);

  if (!config) return <p className="mt-10 text-neutral-500">Loading…</p>;

  if (!config.open) {
    return (
      <p className="mt-10 rounded-md bg-neutral-100 p-5 dark:bg-neutral-900">
        Online booking is not open right now. To advertise, write to{" "}
        <a
          className="break-all font-semibold text-accent underline dark:text-accent-dark"
          href={`mailto:${CONTACT_EMAIL}`}
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    );
  }

  if (booking) {
    const text = `Hello, I have booked an ad for ${booking.business}. Booking code: ${booking.code}. Please confirm.`;
    return (
      <div
        role="status"
        className="mt-10 rounded-md bg-green-50 p-6 text-green-950 dark:bg-green-950 dark:text-green-50"
      >
        <h2 className="font-serif text-2xl font-bold">We have your ad</h2>
        <p className="mt-2">
          Your booking code is <strong>{booking.code}</strong>. Please save it. We
          will check the payment and then put your ad on the site.
        </p>
        <p lang="hi" className="mt-2">
          आपका विज्ञापन मिल गया है। पेमेंट जाँचने के बाद इसे साइट पर लाइव कर दिया जाएगा।
        </p>
        {config.whatsapp && (
          <a
            href={`https://wa.me/91${config.whatsapp}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-block rounded-md bg-green-800 px-5 py-3 font-semibold text-white hover:opacity-90"
          >
            Tell us on WhatsApp
          </a>
        )}
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    if (!banner) {
      setError("Please add your banner in step 2.");
      return;
    }
    const data = new FormData(e.currentTarget);
    data.set("slot", slotId);
    data.set("days", String(days));
    data.set("amount", String(amount));
    data.set("banner", banner, "banner.jpg");
    setSending(true);
    setError("");
    try {
      const { code } = await adsApi<{ code: string }>("submit", {
        method: "POST",
        body: data,
      });
      setBooking({ code, business: String(data.get("business")) });
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <Step n={1} title="Choose a place" titleHi="जगह चुनें">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Place</legend>
          {SLOTS.filter((s) => config.prices?.[s.id]).map((s) => (
            <label
              key={s.id}
              className={`relative flex gap-3 p-3 ${choice} ${s.id === slotId ? picked : unpicked}`}
            >
              <input
                type="radio"
                name="place"
                className="sr-only"
                checked={s.id === slotId}
                onChange={() => setSlotId(s.id)}
              />
              <PagePicture slot={s.id} />
              <span>
                <span className="block font-semibold">{s.name}</span>
                <span lang="hi" className="block text-sm">{s.nameHi}</span>
                <span className="block text-sm text-neutral-600 dark:text-neutral-400">
                  {s.where}
                </span>
                <span className="mt-1 block font-semibold">
                  {rupees(config.prices?.[s.id] ?? 0)} per day
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="mt-5">
          <legend className="mb-2 font-semibold">
            For how many days?{" "}
            <span lang="hi" className="font-normal text-neutral-500">कितने दिन?</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {DAY_OPTIONS.map((d) => (
              <label
                key={d}
                className={`relative px-4 py-2 ${choice} ${d === days ? picked : unpicked}`}
              >
                <input
                  type="radio"
                  name="length"
                  className="sr-only"
                  checked={d === days}
                  onChange={() => setDays(d)}
                />
                {dayText(d)}
              </label>
            ))}
          </div>
        </fieldset>
      </Step>

      <Step n={2} title="Add your banner" titleHi="बैनर डालें">
        <label className="block font-semibold">
          Picture from your phone or computer
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) setFile(chosen);
            }}
            className={`${field} file:mr-3 file:rounded file:border-0 file:bg-accent file:px-3 file:py-1.5 file:font-semibold file:text-white`}
          />
          <span className={hint}>
            Any size works, we fit it for you. A wide picture looks best (
            {slotById(slotId).width} × {slotById(slotId).height}).
          </span>
        </label>
        {bannerError && (
          <p role="alert" className="mt-2 text-red-700 dark:text-red-400">{bannerError}</p>
        )}
        {preview && (
          <figure className="mt-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt="Preview of your ad"
              className="w-full rounded border border-neutral-300 dark:border-neutral-700"
            />
            <figcaption className={hint}>This is how your ad will look.</figcaption>
          </figure>
        )}
      </Step>

      <Step n={3} title="Your details" titleHi="आपकी जानकारी">
        <div className="space-y-4">
          <label className="block font-semibold">
            Business name
            <input
              name="business"
              required
              minLength={2}
              maxLength={80}
              autoComplete="organization"
              className={field}
            />
          </label>
          <label className="block font-semibold">
            Mobile number
            <input
              name="phone"
              required
              type="tel"
              autoComplete="tel-national"
              className={field}
            />
            <span className={hint}>
              Only for us to contact you. It is not shown on the site.
            </span>
          </label>
          <label className="block font-semibold">
            Where should the ad open?{" "}
            <span className="font-normal text-neutral-500">(optional)</span>
            <input
              name="link"
              maxLength={500}
              placeholder="www.yourshop.com"
              className={field}
            />
            <span className={hint}>Website, Instagram link or WhatsApp number.</span>
          </label>
          {/* Hidden from people; only bots fill it. */}
          <input
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="hidden"
          />
        </div>
      </Step>

      <Step n={4} title={`Pay ${rupees(amount)}`} titleHi="पेमेंट करें">
        <p className="mb-4 text-neutral-600 dark:text-neutral-400">
          {slotById(slotId).name}, {dayText(days)} × {rupees(price)}
        </p>
        <div className="flex flex-col items-center gap-5 rounded-md border border-neutral-300 p-5 dark:border-neutral-700 sm:flex-row sm:items-start">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qr}
              alt={`UPI QR code to pay ${rupees(amount)}`}
              width={200}
              height={200}
              className="rounded bg-white"
            />
          )}
          <div className="w-full">
            <p>Scan with PhonePe, Google Pay, Paytm or any UPI app, or pay to this UPI ID:</p>
            <p className="mt-2 flex flex-wrap items-center gap-3">
              <strong className="break-all">{config.upiId}</strong>
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard
                    ?.writeText(config.upiId ?? "")
                    .then(() => setCopied(true), () => {})
                }
                className="rounded border border-neutral-400 px-3 py-1 text-sm hover:border-accent dark:border-neutral-600"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </p>
            {config.upiName && <p className="mt-1 text-sm">Name: {config.upiName}</p>}
            <a
              href={upiLink}
              className="mt-4 inline-block rounded-md border border-accent px-4 py-2 font-semibold text-accent dark:border-accent-dark dark:text-accent-dark sm:hidden"
            >
              Open UPI app
            </a>
          </div>
        </div>
        <label className="mt-5 block font-semibold">
          UPI reference number (UTR)
          <input
            name="utr"
            required
            inputMode="numeric"
            autoComplete="off"
            pattern="\s*([0-9]\s*){12}"
            title="12 digits"
            className={field}
          />
          <span className={hint}>
            After paying, your UPI app shows this 12-digit number in the payment
            details.{" "}
            <span lang="hi">पेमेंट के बाद UPI ऐप में 12 अंकों का यह नंबर दिखता है।</span>
          </span>
        </label>
        <p className="mt-5 text-sm text-neutral-600 dark:text-neutral-400">
          If other ads are booked for the same place, they take turns. We do not
          accept ads for betting, tobacco, alcohol, adult content or false claims.
          If we cannot run your ad, we return your payment. By sending, you agree
          to our{" "}
          <a href="/terms/" target="_blank" className="underline">Terms</a>.
        </p>
        {error && (
          <p
            role="alert"
            className="mt-4 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={sending}
          className="mt-5 w-full rounded-md bg-accent px-5 py-3 text-base font-semibold text-white hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {sending ? "Sending…" : "I have paid, send my ad"}
        </button>
      </Step>
    </form>
  );
}
