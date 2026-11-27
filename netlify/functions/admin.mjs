// /api/admin/* — team workspace. Every route except login needs a signed session.
//   POST   /api/admin/login            { name, password } -> { token, name }
//   GET    /api/admin/apps             all applications
//   PATCH  /api/admin/apps/:id         { status?, owner?, adminNote? }
//   GET    /api/admin/content          events and projects, drafts included
//   PUT    /api/admin/events/:id       create or replace an event
//   DELETE /api/admin/events/:id
//   PUT    /api/admin/projects/:id     create or replace a project
//   DELETE /api/admin/projects/:id
import {
  store, getContent, json, readBody, HttpError, handleError, ID_RE, APP_STATUSES,
  adminConfigured, checkPassword, signSession, verifySession, cleanEvent, cleanProject,
} from "../lib/hub.mjs";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export default async (req) => {
  try {
    const parts = new URL(req.url).pathname.replace(/^\/api\/admin\/?/, "").split("/").filter(Boolean);
    const [area, id] = parts;
    const m = req.method;

    if (area === "login" && m === "POST") {
      if (!adminConfigured()) throw new HttpError(503, "The admin password has not been set up yet. Add ADMIN_PASSWORD in Netlify's environment variables, then redeploy.");
      const b = await readBody(req, 2000);
      const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "";
      if (!name) throw new HttpError(400, "Enter your name so the team can see who made each change.");
      if (!checkPassword(b.password)) {
        await pause(800);
        throw new HttpError(401, "That password is not correct.");
      }
      return json({ token: signSession(name), name });
    }

    const session = verifySession(req);
    if (!session) throw new HttpError(401, "Your session has ended. Sign in again.");
    const s = store();

    if (area === "apps" && !id && m === "GET") {
      const { blobs } = await s.list({ prefix: "app/" });
      const apps = await Promise.all(blobs.map(async ({ key }) => {
        const a = await s.get(key, { type: "json" });
        return a ? { id: key.slice(4), ...a } : null;
      }));
      return json({ apps: apps.filter(Boolean) });
    }

    if (area === "apps" && id && m === "PATCH") {
      if (!ID_RE.test(id)) throw new HttpError(400, "Unknown application.");
      const cur = await s.get("app/" + id, { type: "json" });
      if (!cur) throw new HttpError(404, "This application no longer exists.");
      const b = await readBody(req, 6000);
      const next = { ...cur };
      if (b.status !== undefined) {
        if (!APP_STATUSES.includes(b.status)) throw new HttpError(400, "Unknown status.");
        next.status = b.status;
      }
      if (typeof b.owner === "string") next.owner = b.owner.trim().slice(0, 80);
      if (typeof b.adminNote === "string") next.adminNote = b.adminNote.trim().slice(0, 3000);
      next.updatedAt = new Date().toISOString();
      next.updatedBy = session.n;
      await s.setJSON("app/" + id, next);
      return json({ app: { id, ...next } });
    }

    if (area === "content" && m === "GET") {
      return json(await getContent(s));
    }

    if ((area === "events" || area === "projects") && id) {
      if (!ID_RE.test(id)) throw new HttpError(400, "IDs may use letters, digits, hyphens and underscores only.");
      const c = await getContent(s);
      const list = c[area];
      const idx = list.findIndex((x) => x.id === id);
      if (m === "PUT") {
        const b = await readBody(req);
        const item = { id, ...(area === "events" ? cleanEvent(b) : cleanProject(b)), updatedAt: new Date().toISOString(), updatedBy: session.n };
        if (idx >= 0) list[idx] = item; else list.push(item);
      } else if (m === "DELETE") {
        if (idx < 0) throw new HttpError(404, "Already deleted.");
        list.splice(idx, 1);
      } else {
        throw new HttpError(405, "Method not allowed.");
      }
      c.updatedAt = new Date().toISOString();
      await s.setJSON("content", c);
      return json({ ok: true, content: c });
    }

    throw new HttpError(404, "Not found.");
  } catch (e) {
    return handleError(e);
  }
};

export const config = { path: ["/api/admin/*", "/api/admin"] };
