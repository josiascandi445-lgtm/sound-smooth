/// <reference types="@cloudflare/workers-types" />
// GET /api/admin/activity?page= — registo de atividade administrativa (só admin).
import { requireAdmin } from '../../_lib/admin';
import { json, type Env } from '../../_lib/env';

const PAGE = 50;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const g = await requireAdmin(request, env);
  if (g instanceof Response) return g;
  const page = Math.max(0, Math.min(1000, Number(new URL(request.url).searchParams.get('page')) || 0));
  const rows = await g.db.select<{ id: number; at: string; actor: string | null; action: string; target_user_id: string | null; detail: unknown }>(
    'audit_log', `select=id,at,actor,action,target_user_id,detail&order=at.desc&limit=${PAGE + 1}&offset=${page * PAGE}`);
  return json({ items: rows.slice(0, PAGE), page, hasMore: rows.length > PAGE });
};
