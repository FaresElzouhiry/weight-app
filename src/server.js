// Cloudflare Worker: serves the app and sends empty pushes at the reminder times.
// Needs a KV binding named KV and a cron trigger: */30 * * * *
// It stores push addresses only. Weight, food and health answers never leave the phone.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
const MAX_DEVICES = 5;
const HEADERS = {
  "Cache-Control": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const json = (body, status = 200) => Response.json(body, { status, headers: HEADERS });
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text64 = (value) => b64url(new TextEncoder().encode(JSON.stringify(value)));

async function createKeys(env) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const keys = {
    pub: b64url(await crypto.subtle.exportKey("raw", pair.publicKey)),
    jwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
  await env.KV.put("vapid", JSON.stringify(keys));
  return keys;
}

/** Returns true when the push service accepted the message. */
async function push(env, id, sub) {
  const keys = await env.KV.get("vapid", "json");
  if (!keys) return false;
  const key = await crypto.subtle.importKey("jwk", keys.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = `${text64({ typ: "JWT", alg: "ES256" })}.${text64({
    aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sub.site })}`;
  const sign = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head));
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: { Authorization: `vapid t=${head}.${b64url(sign)}, k=${keys.pub}`, TTL: "7200", Urgency: "high" },
  });
  if (r.status === 404 || r.status === 410) await env.KV.delete("s:" + id);
  if (!r.ok) console.log("push refused", r.status);
  return r.ok;
}

async function api(path, request, env, site) {
  if (request.headers.get("Origin") !== site) return json({ error: "origin" }, 403);
  const body = await request.json().catch(() => ({}));
  if (path === "/subscribe") {
    let url;
    try { url = new URL(body.endpoint); } catch { return json({ error: "endpoint" }, 400); }
    if (url.protocol !== "https:" || !PUSH_HOSTS.test(url.host) || body.endpoint.length > 1000) return json({ error: "endpoint" }, 400);
    const id = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.endpoint)));
    const { keys } = await env.KV.list({ prefix: "s:" });
    if (keys.length >= MAX_DEVICES && !keys.some((k) => k.name === "s:" + id)) return json({ error: "full" }, 409);
    await env.KV.put("s:" + id, JSON.stringify({ endpoint: body.endpoint, site }));
    return json({ id });
  }
  if (typeof body.id !== "string" || !/^[\w-]{43}$/.test(body.id)) return json({ error: "id" }, 400);
  if (path === "/unsubscribe") {
    await env.KV.delete("s:" + body.id);
    return json({ ok: true });
  }
  const sub = await env.KV.get("s:" + body.id, "json");
  return sub && (await push(env, body.id, sub)) ? json({ ok: true }) : json({ error: "push" }, 502);
}

function cairo(time) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(time).map((x) => [x.type, x.value]));
  return { weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), minute: Number(p.hour) * 60 + Number(p.minute) };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && ["/subscribe", "/unsubscribe", "/test"].includes(url.pathname))
      return api(url.pathname, request, env, url.origin);
    if (request.method !== "GET") return json({ error: "method" }, 405);
    if (url.pathname === "/key") return json({ key: ((await env.KV.get("vapid", "json")) || (await createKeys(env))).pub });
    const file = FILES[url.pathname];
    if (!file) return new Response("Not found", { status: 404, headers: HEADERS });
    const body = file.base64 ? Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0)) : file.text;
    return new Response(body, { headers: { ...HEADERS, "Content-Type": file.type } });
  },
  async scheduled(event, env) {
    const { weekday, minute } = cairo(new Date(event.scheduledTime));
    if (!Core.slotAt(weekday, minute)) return;
    const { keys } = await env.KV.list({ prefix: "s:" });
    await Promise.allSettled(keys.map(async (k) => {
      const sub = await env.KV.get(k.name, "json");
      if (sub) await push(env, k.name.slice(2), sub);
    }));
  },
};
