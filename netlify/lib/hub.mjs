// Shared helpers for the IGP Community Hub functions: storage, auth, validation.
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SEED_EVENTS, SEED_PROJECTS } from "./seed.mjs";

/* ---------- storage ---------- */
// On Netlify this is a Blobs store. HUB_LOCAL_DIR switches to plain files for local testing only.
function fileStore(dir) {
  const file = (k) => path.join(dir, encodeURIComponent(k));
  return {
    async get(key, opts = {}) {
      try {
        const t = fs.readFileSync(file(key), "utf8");
        return opts.type === "json" ? JSON.parse(t) : t;
      } catch {
        return null;
      }
    },
    async setJSON(key, value) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file(key), JSON.stringify(value));
    },
    async delete(key) {
      try { fs.unlinkSync(file(key)); } catch {}
    },
    async list({ prefix = "" } = {}) {
      const keys = fs.existsSync(dir) ? fs.readdirSync(dir).map(decodeURIComponent).filter((k) => k.startsWith(prefix)) : [];
      return { blobs: keys.map((key) => ({ key })) };
    },
  };
}

export function store() {
  if (process.env.HUB_LOCAL_DIR) return fileStore(process.env.HUB_LOCAL_DIR);
  return getStore({ name: "igp-hub", consistency: "strong" });
}

export async function getContent(s) {
  let c = await s.get("content", { type: "json" });
  if (!c) {
    c = { events: SEED_EVENTS, projects: SEED_PROJECTS, updatedAt: new Date().toISOString() };
    await s.setJSON("content", c);
  }
  return c;
}

/* ---------- responses ---------- */
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function readBody(req, max = 20000) {
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, "Request is too large.");
  try {
    const v = JSON.parse(text || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new HttpError(400, "Request body must be a JSON object.");
  }
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- auth ---------- */
// One shared team password, set as the ADMIN_PASSWORD environment variable in Netlify.
// Sessions are signed tokens that expire after 12 hours; changing the password signs everyone out.
const SESSION_MS = 12 * 3600 * 1000;

function secret() {
  const p = process.env.ADMIN_PASSWORD;
  if (!p) return null;
  return crypto.createHash("sha256").update("igp-hub-session:" + p).digest();
}

export const adminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

export function checkPassword(pw) {
  const p = process.env.ADMIN_PASSWORD;
  if (!p || typeof pw !== "string") return false;
  const a = crypto.createHash("sha256").update(pw).digest();
  const b = crypto.createHash("sha256").update(p).digest();
  return crypto.timingSafeEqual(a, b);
}

export function signSession(name) {
  const payload = Buffer.from(JSON.stringify({ n: name, exp: Date.now() + SESSION_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return payload + "." + sig;
}

export function verifySession(req) {
  const key = secret();
  if (!key) return null;
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", key).update(payload).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return d.exp > Date.now() ? d : null;
  } catch {
    return null;
  }
}

/* ---------- validation ---------- */
export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const str = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const tags = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 20) : []);
const url = (v) => {
  const s = str(v, 1000);
  return /^https?:\/\//i.test(s) ? s : "";
};
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);

export function cleanEvent(b) {
  const start = str(b.start, 40);
  if (!str(b.title) || isNaN(Date.parse(start))) throw new HttpError(400, "An event needs a title and a valid start time.");
  return {
    title: str(b.title, 300), titleZh: str(b.titleZh, 300),
    start: new Date(start).toISOString(), tz: str(b.tz, 60) || "America/New_York",
    format: oneOf(b.format, ["online", "offline"], "online"),
    place: str(b.place, 40) || "online",
    address: str(b.address, 300), addressZh: str(b.addressZh, 300),
    topic: str(b.topic, 120), topicZh: str(b.topicZh, 120),
    tags: tags(b.tags),
    registration: oneOf(b.registration, ["external", "request"], "external"),
    url: url(b.url),
    published: b.published !== false,
  };
}

export function cleanProject(b) {
  if (!str(b.name) || !str(b.role)) throw new HttpError(400, "A project needs a name and a role.");
  return {
    name: str(b.name, 200), nameZh: str(b.nameZh, 200),
    role: str(b.role, 200), roleZh: str(b.roleZh, 200),
    summary: str(b.summary), summaryZh: str(b.summaryZh),
    place: str(b.place, 40) || "online",
    grade: str(b.grade, 20),
    location: str(b.location, 120), locationZh: str(b.locationZh, 120),
    status: oneOf(b.status, ["open", "filled"], "open"),
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(str(b.deadline, 10)) ? str(b.deadline, 10) : "",
    commitment: str(b.commitment, 120), commitmentZh: str(b.commitmentZh, 120),
    tags: tags(b.tags),
    published: b.published !== false,
    order: Number.isFinite(b.order) ? b.order : 0,
  };
}

export const APP_STATUSES = ["new", "contacted", "introduced", "matched", "archived"];

export function cleanApplication(b, content) {
  const kind = oneOf(b.kind, ["ev", "pj"], null);
  const name = str(b.name, 120);
  const email = str(b.email, 200);
  if (!kind || !ID_RE.test(String(b.itemId || ""))) throw new HttpError(400, "Choose an event or project to apply for.");
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Please fill in your name and a valid email.");
  const list = kind === "ev" ? content.events : content.projects;
  const item = list.find((x) => x.id === b.itemId && x.published !== false);
  if (!item) throw new HttpError(404, "This event or project is no longer listed.");
  if (kind === "pj" && item.status === "filled") throw new HttpError(409, "This role has been filled.");
  return {
    kind, itemId: item.id,
    itemName: item.title || item.name || "", itemNameZh: item.titleZh || item.nameZh || "",
    role: item.role || "",
    name, email,
    phone: str(b.phone, 60), grade: str(b.grade, 30), city: str(b.city, 120),
    igpContact: str(b.igpContact, 120), note: str(b.note, 3000),
    lang: b.lang === "zh" ? "zh" : "en",
    status: "new", owner: "", adminNote: "",
    createdAt: new Date().toISOString(),
  };
}

export function handleError(e) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: "Something went wrong on the server. Please try again." }, 500);
}
