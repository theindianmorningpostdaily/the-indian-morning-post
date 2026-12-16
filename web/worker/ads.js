// Reader advertisements: booking, owner approval and the list of live ads.
// Needs two secrets on the Worker: SUPABASE_SERVICE_ROLE_KEY and
// ADS_ADMIN_PASSWORD. SUPABASE_URL is a plain variable in wrangler.jsonc.
// Optional secrets for phone alerts: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.

// Keep in step with src/lib/ads.ts and the check in db/ads.sql.
const SLOT_NAMES = {
  top: "Top of every page",
  home: "Middle of homepage",
  article: "Inside news articles",
  bottom: "Bottom of every page",
};
const SLOTS = Object.keys(SLOT_NAMES);
const DAYS = [1, 3, 7, 15, 30];
const BUCKET = "ad-banners";
const MAX_BANNER = 1_500_000;
const MAX_PENDING = 200;
const MAX_PENDING_PER_PHONE = 5;
const MIN_PASSWORD = 12;

class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200, cache = "no-store") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache },
  });
}

async function supabase(env, path, init = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...init.headers },
  });
  if (!res.ok) {
    const body = await res.text();
    const err = new Error(`Supabase ${res.status}: ${body.slice(0, 300)}`);
    err.duplicate = body.includes("23505");
    throw err;
  }
  return res;
}

const select = async (env, query) =>
  (await supabase(env, `/rest/v1/${query}`)).json();

async function write(env, method, query, row) {
  const res = await supabase(env, `/rest/v1/${query}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(row),
  });
  return res.json();
}

const imageUrl = (env, path) =>
  `${env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;

// Tells the owner on Telegram. The advertiser's phone number stays out of it.
async function sendTelegram(env, text) {
  const token = (env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chat = (env.TELEGRAM_CHAT_ID ?? "").trim();
  if (!token || !chat) {
    throw new Problem(503, "Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Cloudflare.");
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chat,
      text,
      link_preview_options: { is_disabled: true },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const { description } = await res.json().catch(() => ({}));
    throw new Problem(502, `Telegram said: ${description ?? res.status}`);
  }
}

// A booking is already saved by now, so a failed alert is only logged.
async function alertOwner(env, ad, origin) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  const text = [
    "Naya ad aaya hai",
    "",
    ad.business,
    `${SLOT_NAMES[ad.slot]}, ${ad.days} din`,
    `Rakam: ₹${ad.amount.toLocaleString("en-IN")}`,
    `UTR: ${ad.utr}`,
    "",
    "UPI app mein paisa milakar yahan confirm karein:",
    `${origin}/ads-admin/`,
  ].join("\n");
  try {
    await sendTelegram(env, text);
  } catch (err) {
    console.error("Telegram alert failed:", err.message);
  }
}

async function getSettings(env) {
  const [row] = await select(env, "ad_settings?id=eq.1&select=*");
  return row ?? { upi_id: "", upi_name: "", whatsapp: "", prices: {} };
}

// ---------------------------------------------------------------- public ---

async function config(env) {
  const s = await getSettings(env);
  const prices = {};
  for (const slot of SLOTS) if (s.prices?.[slot] > 0) prices[slot] = s.prices[slot];
  const open = Boolean(s.upi_id) && Object.keys(prices).length > 0;
  return json(
    open
      ? { open, prices, upiId: s.upi_id, upiName: s.upi_name, whatsapp: s.whatsapp }
      : { open },
  );
}

async function live(env) {
  const now = new Date().toISOString();
  const rows = await select(
    env,
    `ads?select=id,slot,business,link,image_path&status=eq.live&ends_at=gt.${now}&limit=200`,
  );
  const ads = rows.map(({ image_path, ...ad }) => ({
    ...ad,
    image: imageUrl(env, image_path),
  }));
  return json({ ads }, 200, "public, max-age=60");
}

function cleanPhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^(0|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

// Accepts a web address, or a phone number which becomes a WhatsApp link.
function cleanLink(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const phone = /^[\d\s+()-]+$/.test(text) && cleanPhone(text);
  if (phone) return `https://wa.me/91${phone}`;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (/^https?:$/.test(url.protocol) && url.hostname.includes(".") && url.href.length <= 500) {
      return url.href;
    }
  } catch {}
  throw new Problem(400, "Please check the link. Example: www.yourshop.com");
}

async function submit(request, env, ctx) {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BANNER + 100_000) {
    throw new Problem(413, "The banner is too large.");
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new Problem(400, "The form could not be read. Please try again.");
  }
  // Hidden field: people never fill it, bots do.
  if (form.get("website")) throw new Problem(400, "Please try again.");

  const slot = form.get("slot");
  const days = Number(form.get("days"));
  const business = String(form.get("business") ?? "").trim().slice(0, 80);
  const phone = cleanPhone(form.get("phone"));
  const utr = String(form.get("utr") ?? "").replace(/\s/g, "");
  const link = cleanLink(form.get("link"));
  const banner = form.get("banner");

  if (!SLOTS.includes(slot) || !DAYS.includes(days)) {
    throw new Problem(400, "Please choose a place and number of days.");
  }
  if (business.length < 2) throw new Problem(400, "Please enter your business name.");
  if (!phone) throw new Problem(400, "Please enter a 10-digit mobile number.");
  if (!/^\d{12}$/.test(utr)) {
    throw new Problem(400, "The UPI reference number (UTR) has 12 digits.");
  }
  if (!banner || typeof banner === "string") throw new Problem(400, "Please add your banner.");
  const bytes = new Uint8Array(await banner.arrayBuffer());
  if (bytes.length > MAX_BANNER) throw new Problem(413, "The banner is too large.");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Problem(400, "The banner could not be read. Please try another picture.");
  }

  const settings = await getSettings(env);
  const price = settings.prices?.[slot];
  if (!settings.upi_id || !(price > 0)) throw new Problem(409, "This place is not available now.");
  const amount = price * days;
  if (Number(form.get("amount")) !== amount) {
    throw new Problem(
      409,
      "The price changed while you were booking. Please contact us with your UPI reference number.",
    );
  }

  const pending = await select(env, `ads?select=phone,utr&status=eq.pending&limit=${MAX_PENDING}`);
  if (
    pending.length >= MAX_PENDING ||
    pending.filter((p) => p.phone === phone).length >= MAX_PENDING_PER_PHONE
  ) {
    throw new Problem(429, "Too many bookings are waiting for review. Please try again later.");
  }
  const used = new Problem(409, "This UPI reference number has already been used for a booking.");
  if ((await select(env, `ads?select=id&utr=eq.${utr}&status=neq.rejected`)).length) throw used;

  const path = `${crypto.randomUUID()}.jpg`;
  await supabase(env, `/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "max-age=31536000" },
    body: bytes,
  });
  try {
    const [ad] = await write(env, "POST", "ads", {
      business, phone, slot, days, amount, link, utr, image_path: path,
    });
    ctx.waitUntil(alertOwner(env, ad, new URL(request.url).origin));
    return json({ code: ad.id.slice(0, 8).toUpperCase() }, 201);
  } catch (err) {
    if (err.duplicate) throw used;
    throw err;
  }
}

// ----------------------------------------------------------------- owner ---

async function requireOwner(request, env) {
  const expected = env.ADS_ADMIN_PASSWORD ?? "";
  if (expected.length < MIN_PASSWORD) {
    throw new Problem(503, `Set ADS_ADMIN_PASSWORD (at least ${MIN_PASSWORD} characters) in Cloudflare.`);
  }
  const header = request.headers.get("Authorization") ?? "";
  let given = "";
  try {
    given = decodeURIComponent(header.replace(/^Bearer /, ""));
  } catch {}
  // Compare hashes in full, so timing says nothing about the password.
  const digest = async (text) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff) throw new Problem(401, "Wrong password.");
}

async function ownerList(env) {
  const [settings, waiting, rest] = await Promise.all([
    getSettings(env),
    select(env, "ads?select=*&status=eq.pending&order=created_at.asc&limit=200"),
    select(env, "ads?select=*&status=neq.pending&order=created_at.desc&limit=200"),
  ]);
  const ads = [...waiting, ...rest].map((ad) => ({ ...ad, image: imageUrl(env, ad.image_path) }));
  return json({ settings, ads });
}

async function ownerDecide(body, env) {
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Problem(400, "Unknown ad.");
  const [ad] = await select(env, `ads?id=eq.${id}&select=days`);
  if (!ad) throw new Problem(404, "Unknown ad.");

  const now = Date.now();
  const moves = {
    approve: ["pending", {
      status: "live",
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + ad.days * 86_400_000).toISOString(),
    }],
    reject: ["pending", { status: "rejected" }],
    stop: ["live", { status: "stopped" }],
    resume: ["stopped", { status: "live" }],
  };
  const move = Object.hasOwn(moves, body.action) && moves[body.action];
  if (!move) throw new Problem(400, "Unknown action.");
  // Filtering on the old status makes a double click harmless.
  const changed = await write(env, "PATCH", `ads?id=eq.${id}&status=eq.${move[0]}`, move[1]);
  if (!changed.length) throw new Problem(409, "This ad was already updated. Please refresh.");
  return ownerList(env);
}

async function ownerSettings(body, env) {
  const upi = String(body.upi_id ?? "").trim();
  if (upi && !/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/.test(upi)) {
    throw new Problem(400, "Please check the UPI ID. Example: name@okhdfcbank");
  }
  const whatsapp = body.whatsapp ? cleanPhone(body.whatsapp) : "";
  if (whatsapp === null) throw new Problem(400, "Please enter a 10-digit WhatsApp number.");
  const prices = {};
  for (const slot of SLOTS) {
    const price = Number(body.prices?.[slot] || 0);
    if (!Number.isInteger(price) || price < 0 || price > 100_000) {
      throw new Problem(400, "Prices must be whole rupees.");
    }
    prices[slot] = price;
  }
  await write(env, "PATCH", "ad_settings?id=eq.1", {
    upi_id: upi,
    upi_name: String(body.upi_name ?? "").trim().slice(0, 60),
    whatsapp,
    prices,
    updated_at: new Date().toISOString(),
  });
  return ownerList(env);
}

// ---------------------------------------------------------------- router ---

export async function handleAds(request, env, ctx) {
  const { pathname } = new URL(request.url);
  const route = `${request.method} ${pathname.replace(/\/$/, "")}`;
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      // Not set up yet: the site carries on without ads.
      if (route === "GET /api/ads/config") return json({ open: false });
      if (route === "GET /api/ads/live") return json({ ads: [] });
      throw new Problem(503, "Set SUPABASE_SERVICE_ROLE_KEY in Cloudflare.");
    }
    switch (route) {
      case "GET /api/ads/config":
        return await config(env);
      case "GET /api/ads/live":
        return await live(env);
      case "POST /api/ads/submit":
        return await submit(request, env, ctx);
      // Owner calls are all POST so the service worker never caches them.
      case "POST /api/ads/admin/list":
        await requireOwner(request, env);
        return await ownerList(env);
      case "POST /api/ads/admin/decide":
        await requireOwner(request, env);
        return await ownerDecide(await request.json(), env);
      case "POST /api/ads/admin/settings":
        await requireOwner(request, env);
        return await ownerSettings(await request.json(), env);
      case "POST /api/ads/admin/test-alert":
        await requireOwner(request, env);
        await sendTelegram(env, "Test: ad alerts chal rahe hain.");
        return await ownerList(env);
      default:
        return json({ error: "Not found" }, 404);
    }
  } catch (err) {
    if (err instanceof Problem) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: "Something went wrong. Please try again in a few minutes." }, 500);
  }
}
