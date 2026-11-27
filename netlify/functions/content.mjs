// GET /api/content — published events and projects for the public site.
import { store, getContent, json, handleError } from "../lib/hub.mjs";

export default async (req) => {
  if (req.method !== "GET") return json({ error: "Method not allowed." }, 405);
  try {
    const c = await getContent(store());
    return json({
      events: c.events.filter((e) => e.published !== false),
      projects: c.projects.filter((p) => p.published !== false),
      updatedAt: c.updatedAt,
    });
  } catch (e) {
    return handleError(e);
  }
};

export const config = { path: "/api/content" };
