/// <reference types="@cloudflare/workers-types" />
// GET /api/admin/session — confirma que o utilizador é admin (e aplica o bootstrap do primeiro admin, se configurado).
import { requireAdmin } from '../../_lib/admin';
import { json, type Env } from '../../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  return json({ admin: true, email: g.actorEmail });
};
