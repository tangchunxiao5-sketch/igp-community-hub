// POST /api/apply — a student or parent applies for a project role or asks about an event.
import crypto from "node:crypto";
import { store, getContent, json, readBody, cleanApplication, handleError } from "../lib/hub.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const body = await readBody(req);
    // Honeypot: real visitors never see or fill this field.
    if (body.website) return json({ ok: true });
    const s = store();
    const app = cleanApplication(body, await getContent(s));
    const id = new Date().toISOString().replace(/\D/g, "").slice(0, 14) + "-" + crypto.randomBytes(3).toString("hex");
    await s.setJSON("app/" + id, app);
    return json({ ok: true, id });
  } catch (e) {
    return handleError(e);
  }
};

export const config = { path: "/api/apply" };
