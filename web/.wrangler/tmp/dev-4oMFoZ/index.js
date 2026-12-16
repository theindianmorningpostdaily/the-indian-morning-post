var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/bundle-oKSgGC/strip-cf-connecting-ip-header.js
function stripCfConnectingIPHeader(input, init) {
  const request = new Request(input, init);
  request.headers.delete("CF-Connecting-IP");
  return request;
}
__name(stripCfConnectingIPHeader, "stripCfConnectingIPHeader");
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, argArray) {
    return Reflect.apply(target, thisArg, [
      stripCfConnectingIPHeader.apply(null, argArray)
    ]);
  }
});

// worker/ads.js
var SLOTS = ["top", "home", "article", "bottom"];
var DAYS = [1, 3, 7, 15, 30];
var BUCKET = "ad-banners";
var MAX_BANNER = 15e5;
var MAX_PENDING = 200;
var MAX_PENDING_PER_PHONE = 5;
var MIN_PASSWORD = 12;
var Problem = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
__name(Problem, "Problem");
function json(data, status = 200, cache = "no-store") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": cache }
  });
}
__name(json, "json");
async function supabase(env, path, init = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...init.headers }
  });
  if (!res.ok) {
    const body = await res.text();
    const err = new Error(`Supabase ${res.status}: ${body.slice(0, 300)}`);
    err.duplicate = body.includes("23505");
    throw err;
  }
  return res;
}
__name(supabase, "supabase");
var select = /* @__PURE__ */ __name(async (env, query) => (await supabase(env, `/rest/v1/${query}`)).json(), "select");
async function write(env, method, query, row) {
  const res = await supabase(env, `/rest/v1/${query}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(row)
  });
  return res.json();
}
__name(write, "write");
var imageUrl = /* @__PURE__ */ __name((env, path) => `${env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`, "imageUrl");
async function getSettings(env) {
  const [row] = await select(env, "ad_settings?id=eq.1&select=*");
  return row ?? { upi_id: "", upi_name: "", whatsapp: "", prices: {} };
}
__name(getSettings, "getSettings");
async function config(env) {
  const s = await getSettings(env);
  const prices = {};
  for (const slot of SLOTS)
    if (s.prices?.[slot] > 0)
      prices[slot] = s.prices[slot];
  const open = Boolean(s.upi_id) && Object.keys(prices).length > 0;
  return json(
    open ? { open, prices, upiId: s.upi_id, upiName: s.upi_name, whatsapp: s.whatsapp } : { open }
  );
}
__name(config, "config");
async function live(env) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const rows = await select(
    env,
    `ads?select=id,slot,business,link,image_path&status=eq.live&ends_at=gt.${now}&limit=200`
  );
  const ads = rows.map(({ image_path, ...ad }) => ({
    ...ad,
    image: imageUrl(env, image_path)
  }));
  return json({ ads }, 200, "public, max-age=60");
}
__name(live, "live");
function cleanPhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^(0|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
__name(cleanPhone, "cleanPhone");
function cleanLink(value) {
  const text = String(value ?? "").trim();
  if (!text)
    return null;
  const phone = /^[\d\s+()-]+$/.test(text) && cleanPhone(text);
  if (phone)
    return `https://wa.me/91${phone}`;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (/^https?:$/.test(url.protocol) && url.hostname.includes(".") && url.href.length <= 500) {
      return url.href;
    }
  } catch {
  }
  throw new Problem(400, "Please check the link. Example: www.yourshop.com");
}
__name(cleanLink, "cleanLink");
async function submit(request, env) {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BANNER + 1e5) {
    throw new Problem(413, "The banner is too large.");
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new Problem(400, "The form could not be read. Please try again.");
  }
  if (form.get("website"))
    throw new Problem(400, "Please try again.");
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
  if (business.length < 2)
    throw new Problem(400, "Please enter your business name.");
  if (!phone)
    throw new Problem(400, "Please enter a 10-digit mobile number.");
  if (!/^\d{12}$/.test(utr)) {
    throw new Problem(400, "The UPI reference number (UTR) has 12 digits.");
  }
  if (!banner || typeof banner === "string")
    throw new Problem(400, "Please add your banner.");
  const bytes = new Uint8Array(await banner.arrayBuffer());
  if (bytes.length > MAX_BANNER)
    throw new Problem(413, "The banner is too large.");
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) {
    throw new Problem(400, "The banner could not be read. Please try another picture.");
  }
  const settings = await getSettings(env);
  const price = settings.prices?.[slot];
  if (!settings.upi_id || !(price > 0))
    throw new Problem(409, "This place is not available now.");
  const amount = price * days;
  if (Number(form.get("amount")) !== amount) {
    throw new Problem(
      409,
      "The price changed while you were booking. Please contact us with your UPI reference number."
    );
  }
  const pending = await select(env, `ads?select=phone,utr&status=eq.pending&limit=${MAX_PENDING}`);
  if (pending.length >= MAX_PENDING || pending.filter((p) => p.phone === phone).length >= MAX_PENDING_PER_PHONE) {
    throw new Problem(429, "Too many bookings are waiting for review. Please try again later.");
  }
  const used = new Problem(409, "This UPI reference number has already been used for a booking.");
  if ((await select(env, `ads?select=id&utr=eq.${utr}&status=neq.rejected`)).length)
    throw used;
  const path = `${crypto.randomUUID()}.jpg`;
  await supabase(env, `/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "max-age=31536000" },
    body: bytes
  });
  try {
    const [ad] = await write(env, "POST", "ads", {
      business,
      phone,
      slot,
      days,
      amount,
      link,
      utr,
      image_path: path
    });
    return json({ code: ad.id.slice(0, 8).toUpperCase() }, 201);
  } catch (err) {
    if (err.duplicate)
      throw used;
    throw err;
  }
}
__name(submit, "submit");
async function requireOwner(request, env) {
  const expected = env.ADS_ADMIN_PASSWORD ?? "";
  if (expected.length < MIN_PASSWORD) {
    throw new Problem(503, `Set ADS_ADMIN_PASSWORD (at least ${MIN_PASSWORD} characters) in Cloudflare.`);
  }
  const header = request.headers.get("Authorization") ?? "";
  let given = "";
  try {
    given = decodeURIComponent(header.replace(/^Bearer /, ""));
  } catch {
  }
  const digest = /* @__PURE__ */ __name(async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), "digest");
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  if (diff)
    throw new Problem(401, "Wrong password.");
}
__name(requireOwner, "requireOwner");
async function ownerList(env) {
  const [settings, waiting, rest] = await Promise.all([
    getSettings(env),
    select(env, "ads?select=*&status=eq.pending&order=created_at.asc&limit=200"),
    select(env, "ads?select=*&status=neq.pending&order=created_at.desc&limit=200")
  ]);
  const ads = [...waiting, ...rest].map((ad) => ({ ...ad, image: imageUrl(env, ad.image_path) }));
  return json({ settings, ads });
}
__name(ownerList, "ownerList");
async function ownerDecide(body, env) {
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id))
    throw new Problem(400, "Unknown ad.");
  const [ad] = await select(env, `ads?id=eq.${id}&select=days`);
  if (!ad)
    throw new Problem(404, "Unknown ad.");
  const now = Date.now();
  const moves = {
    approve: ["pending", {
      status: "live",
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + ad.days * 864e5).toISOString()
    }],
    reject: ["pending", { status: "rejected" }],
    stop: ["live", { status: "stopped" }],
    resume: ["stopped", { status: "live" }]
  };
  const move = Object.hasOwn(moves, body.action) && moves[body.action];
  if (!move)
    throw new Problem(400, "Unknown action.");
  const changed = await write(env, "PATCH", `ads?id=eq.${id}&status=eq.${move[0]}`, move[1]);
  if (!changed.length)
    throw new Problem(409, "This ad was already updated. Please refresh.");
  return ownerList(env);
}
__name(ownerDecide, "ownerDecide");
async function ownerSettings(body, env) {
  const upi = String(body.upi_id ?? "").trim();
  if (upi && !/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/.test(upi)) {
    throw new Problem(400, "Please check the UPI ID. Example: name@okhdfcbank");
  }
  const whatsapp = body.whatsapp ? cleanPhone(body.whatsapp) : "";
  if (whatsapp === null)
    throw new Problem(400, "Please enter a 10-digit WhatsApp number.");
  const prices = {};
  for (const slot of SLOTS) {
    const price = Number(body.prices?.[slot] || 0);
    if (!Number.isInteger(price) || price < 0 || price > 1e5) {
      throw new Problem(400, "Prices must be whole rupees.");
    }
    prices[slot] = price;
  }
  await write(env, "PATCH", "ad_settings?id=eq.1", {
    upi_id: upi,
    upi_name: String(body.upi_name ?? "").trim().slice(0, 60),
    whatsapp,
    prices,
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  });
  return ownerList(env);
}
__name(ownerSettings, "ownerSettings");
async function handleAds(request, env) {
  const { pathname } = new URL(request.url);
  const route = `${request.method} ${pathname.replace(/\/$/, "")}`;
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      if (route === "GET /api/ads/config")
        return json({ open: false });
      if (route === "GET /api/ads/live")
        return json({ ads: [] });
      throw new Problem(503, "Set SUPABASE_SERVICE_ROLE_KEY in Cloudflare.");
    }
    switch (route) {
      case "GET /api/ads/config":
        return await config(env);
      case "GET /api/ads/live":
        return await live(env);
      case "POST /api/ads/submit":
        return await submit(request, env);
      case "POST /api/ads/admin/list":
        await requireOwner(request, env);
        return await ownerList(env);
      case "POST /api/ads/admin/decide":
        await requireOwner(request, env);
        return await ownerDecide(await request.json(), env);
      case "POST /api/ads/admin/settings":
        await requireOwner(request, env);
        return await ownerSettings(await request.json(), env);
      default:
        return json({ error: "Not found" }, 404);
    }
  } catch (err) {
    if (err instanceof Problem)
      return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: "Something went wrong. Please try again in a few minutes." }, 500);
  }
}
__name(handleAds, "handleAds");

// worker/index.js
var CANONICAL_HOST = "theindianmorningpost.online";
var REDIRECT_HOSTS = /* @__PURE__ */ new Set([
  "www.theindianmorningpost.online",
  "the-indian-morning-post.theindianmorningpostdaily.workers.dev"
]);
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (REDIRECT_HOSTS.has(url.hostname)) {
      url.protocol = "https:";
      url.hostname = CANONICAL_HOST;
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith("/api/ads/"))
      return handleAds(request, env);
    return env.ASSETS.fetch(request);
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-oKSgGC/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-oKSgGC/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof __Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
__name(__Facade_ScheduledController__, "__Facade_ScheduledController__");
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = (request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    };
    #dispatcher = (type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    };
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
