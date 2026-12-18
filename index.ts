// Supabase Edge Function: resolve-link
// Follows the redirects of a short Google Maps / Amap link and reports where it ends up,
// plus any coordinates it can find. It only talks to Google and Amap hosts.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const ALLOWED: RegExp[] = [
  /(^|\.)google\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/,
  /(^|\.)goo\.gl$/,
  /^g\.co$/,
  /(^|\.)amap\.com$/,
  /(^|\.)gaode\.com$/,
  /(^|\.)opnavi\.com$/,
];

export function okHost(h: string): boolean {
  h = h.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h === "localhost") return false;
  return ALLOWED.some((r) => r.test(h));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

export type Candidate = { kind: string; lat: number; lon: number; raw: string };

export function scan(text: string): Candidate[] {
  text = text.replace(/&amp;/g, "&");
  try {
    text = text + " " + decodeURIComponent(text.replace(/%(?![0-9a-fA-F]{2})/g, "%25"));
  } catch {
    text = text + " " + text.replace(/%2C/gi, ",").replace(/%40/g, "@").replace(/%21/g, "!");
  }
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const add = (kind: string, a: string, b: string, lonFirst: boolean, raw: string) => {
    let lat = parseFloat(a), lon = parseFloat(b);
    if (lonFirst) [lat, lon] = [lon, lat];
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    if (lat === 0 && lon === 0) return;
    const k = kind + "|" + lat.toFixed(5) + "|" + lon.toFixed(5);
    if (seen.has(k) || out.length >= 20) return;
    seen.add(k);
    out.push({ kind, lat, lon, raw: raw.slice(0, 80) });
  };
  const num = "(-?\\d{1,3}\\.\\d+)";
  for (const m of text.matchAll(new RegExp("!3d" + num + "!4d" + num, "g"))) add("google-pin", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp("@" + num + "," + num, "g"))) add("google-center", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp("[?&](?:q|ll|query|destination|center|sll|daddr)=" + num + "(?:,|%2C)" + num, "gi"))) add("query-lat,lon", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp("(?:position|lnglat|location)=" + num + "(?:,|%2C)" + num, "gi"))) add("position-lon,lat", m[1], m[2], true, m[0]);
  for (const m of text.matchAll(new RegExp("[?&]p=[^&,]*," + num + "," + num, "gi"))) add("amap-p-lat,lon", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp("[?&](?:lng|lon|longitude)=" + num + "&(?:lat|latitude)=" + num, "gi"))) add("lng,lat-params", m[1], m[2], true, m[0]);
  for (const m of text.matchAll(new RegExp("[?&](?:lat|latitude)=" + num + "&(?:lng|lon|longitude)=" + num, "gi"))) add("lat,lng-params", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp('"(?:lat|latitude)"\\s*:\\s*"?' + num + '"?\\s*,\\s*"(?:lng|lon|longitude)"\\s*:\\s*"?' + num + '"?', "gi"))) add("json-lat,lng", m[1], m[2], false, m[0]);
  for (const m of text.matchAll(new RegExp('"(?:lng|lon|longitude)"\\s*:\\s*"?' + num + '"?\\s*,\\s*"(?:lat|latitude)"\\s*:\\s*"?' + num + '"?', "gi"))) add("json-lng,lat", m[1], m[2], true, m[0]);
  return out;
}

export function htmlRedirect(html: string, base: URL): URL | null {
  const pats = [
    /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"'>\s]+)/i,
    /location\.replace\(\s*["']([^"']+)["']\s*\)/i,
    /(?:window\.|document\.|top\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i,
  ];
  for (const p of pats) {
    const m = html.match(p);
    if (m) {
      try {
        return new URL(m[1].replace(/&amp;/g, "&"), base);
      } catch { /* ignore */ }
    }
  }
  return null;
}

function metaOf(html: string) {
  const title = (html.match(/<title[^>]*>([^<]{0,200})</i) || [])[1] || "";
  const og = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{0,200})/i) || [])[1] || "";
  return { title: title.trim(), ogTitle: og.trim() };
}

async function readLimited(res: Response, max: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    if (n >= max) {
      await reader.cancel();
      break;
    }
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  return new TextDecoder().decode(all);
}

export async function resolve(input: string, doFetch: typeof fetch = fetch) {
  let cur: URL;
  try {
    cur = new URL(input);
  } catch {
    return { status: 400, body: { error: "That is not a valid link" } };
  }
  if (cur.protocol !== "https:" && cur.protocol !== "http:") {
    return { status: 400, body: { error: "Only web links are allowed" } };
  }
  const chain: { url: string; status: number; note?: string }[] = [];
  const found: Candidate[] = [];
  const addFound = (u: string) => {
    for (const c of scan(u)) {
      if (!found.some((f) => f.kind === c.kind && Math.abs(f.lat - c.lat) < 1e-6 && Math.abs(f.lon - c.lon) < 1e-6)) found.push(c);
    }
  };
  addFound(cur.href);
  for (let hop = 0; hop < 10; hop++) {
    if (!okHost(cur.hostname)) {
      return { status: 400, body: { error: "Link host is not allowed: " + cur.hostname, chain } };
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    let res: Response;
    try {
      res = await doFetch(cur.href, {
        redirect: "manual",
        signal: ctl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
          "Accept-Language": "en",
        },
      });
    } catch (e) {
      clearTimeout(timer);
      chain.push({ url: cur.href, status: 0, note: String(e) });
      if (found.length) {
        return {
          status: 200,
          body: {
            finalUrl: cur.href, httpStatus: 0, chain, title: "", ogTitle: "", candidates: found,
            warning: "Could not open the last page (" + cur.hostname + "), but its address contains coordinates.",
          },
        };
      }
      return { status: 502, body: { error: "Could not reach " + cur.hostname, chain } };
    }
    clearTimeout(timer);
    chain.push({ url: cur.href, status: res.status });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      let next: URL;
      try {
        next = new URL(loc, cur);
      } catch {
        return { status: 502, body: { error: "Bad redirect", chain } };
      }
      if (/^consent\./.test(next.hostname)) {
        const c = next.searchParams.get("continue");
        if (c) {
          try {
            next = new URL(c);
          } catch { /* keep consent url */ }
        }
      }
      addFound(next.href);
      if (/(^|\.)(amap|gaode)\.com$/.test(next.hostname) && scan(next.href).length) {
        chain.push({ url: next.href, status: 0, note: "not opened: the address already contains coordinates" });
        return { status: 200, body: { finalUrl: next.href, httpStatus: 0, chain, title: "", ogTitle: "", candidates: found } };
      }
      cur = next;
      continue;
    }
    let html = "";
    try {
      html = await readLimited(res, 300000);
    } catch { /* ignore */ }
    const js = htmlRedirect(html, cur);
    if (js && js.href !== cur.href && okHost(js.hostname) && hop < 9) {
      chain[chain.length - 1].note = "page redirect (meta/JavaScript)";
      cur = js;
      continue;
    }
    const meta = metaOf(html);
    return {
      status: 200,
      body: {
        finalUrl: cur.href,
        httpStatus: res.status,
        chain,
        title: meta.title,
        ogTitle: meta.ogTitle,
        // Google pages put a default map position (based on where the request comes from) into
        // their HTML, so only the addresses in the redirect chain are trusted for Google.
        candidates: /(^|\.)google\.[a-z.]+$/.test(cur.hostname)
          ? found
          : [...found, ...scan(cur.href + " " + html).filter((c) => !found.some((f) => f.kind === c.kind && Math.abs(f.lat - c.lat) < 1e-6 && Math.abs(f.lon - c.lon) < 1e-6))],
      },
    };
  }
  return { status: 508, body: { error: "Too many redirects", chain } };
}


// ---- Place search through OpenStreetMap-based services (so the browser does not call them directly)
export type Place = { name: string; addr: string; lat: number; lon: number; src: string };
// Nominatim's rules ask for an identifying User-Agent with a real contact. A placeholder address
// can get the request refused. Set your email as a Supabase secret named CONTACT_EMAIL
// (Edge Functions > Secrets), or edit the fallback text below.
const CONTACT = (typeof Deno !== "undefined" && Deno.env.get("CONTACT_EMAIL")) || "replace-with-your-email@example.com";
const UA = "PlanItineraryApp/1.0 (personal trip planner; contact: " + CONTACT + ")";

async function searchOne(source: string, q: string, doFetch: typeof fetch = fetch) {
  const url = source === "nominatim"
    ? "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=en&q=" + encodeURIComponent(q)
    : "https://photon.komoot.io/api/?limit=6&q=" + encodeURIComponent(q);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await doFetch(url, { signal: ctl.signal, headers: { "User-Agent": UA, "Accept": "application/json" } });
    clearTimeout(timer);
    if (!res.ok) return { status: 502, body: { error: "The search service answered " + res.status } };
    const j = await res.json();
    const items: Place[] = [];
    if (source === "nominatim") {
      for (const x of Array.isArray(j) ? j : []) {
        const lat = parseFloat(x.lat), lon = parseFloat(x.lon);
        if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
        const parts = String(x.display_name || "").split(",").map((p: string) => p.trim()).filter(Boolean);
        const name = (x.name && String(x.name)) || parts[0] || "";
        if (!name) continue;
        const rest = parts[0] === name ? parts.slice(1) : parts;
        items.push({ name, addr: rest.join(", "), lat, lon, src: "OpenStreetMap" });
      }
    } else {
      for (const f of j?.features || []) {
        const p = f.properties || {}, c = f.geometry?.coordinates;
        if (!c || c.length < 2) continue;
        const street = p.street ? p.street + (p.housenumber ? " " + p.housenumber : "") : "";
        const name = p.name || street || p.city || "";
        if (!name) continue;
        const parts: string[] = [];
        for (const x of [street, p.city || p.district || p.county, p.state, p.country]) {
          if (x && x !== name && !parts.includes(x)) parts.push(x);
        }
        items.push({ name, addr: parts.join(", "), lat: c[1], lon: c[0], src: "OpenStreetMap" });
      }
    }
    return { status: 200, body: { items } };
  } catch {
    clearTimeout(timer);
    return { status: 502, body: { error: "Could not reach the search service" } };
  }
}

// Tries the requested service first; if it fails (refused, rate limited, unreachable) the other one is tried,
// so one blocked service does not break location search. The error lists what each service answered.
export async function searchPlaces(source: string, q: string, doFetch: typeof fetch = fetch) {
  const order = source === "nominatim" ? ["nominatim", "photon"] : ["photon", "nominatim"];
  const errs: string[] = [];
  for (const s of order) {
    const r = await searchOne(s, q, doFetch);
    if (r.status === 200) return r;
    errs.push(s + ": " + String((r.body as { error?: string }).error || r.status));
  }
  return { status: 502, body: { error: errs.join("; ") } };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let input = "";
  try {
    if (req.method === "POST") {
      const b = await req.json();
      if (b?.mode === "search") {
        const q = String(b.q || "").trim();
        if (!q || q.length > 200) return json({ error: "Send the search text in q" }, 400);
        const r = await searchPlaces(b.source === "nominatim" ? "nominatim" : "photon", q);
        return json(r.body, r.status);
      }
      input = String(b?.url || "");
    } else {
      input = new URL(req.url).searchParams.get("url") || "";
    }
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (!input || input.length > 2000) return json({ error: "Send a link in the url field" }, 400);
  const r = await resolve(input.trim());
  return json(r.body, r.status);
});
