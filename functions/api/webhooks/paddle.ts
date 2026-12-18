/// <reference types="@cloudflare/workers-types" />
// POST /api/webhooks/paddle — único ponto que concede ou retira VIP.
// 1) lê o corpo BRUTO  2) verifica a assinatura  3) processa de forma idempotente  4) responde 200 em <5 s.
import { handlePaddleEvent, verifyPaddleSignature, type PaddleEvent } from '../../../shared/paddle';
import { json, paddleEnvName, supabaseConfigured, type Env } from '../../_lib/env';
import { SupabasePaddleStore } from '../../_lib/paddleStore';
import { Supabase } from '../../_lib/supabase';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.PADDLE_WEBHOOK_SECRET || !supabaseConfigured(env)) return json({ error: 'not_configured' }, 503);

  const raw = await request.text(); // não parsear antes de verificar: qualquer alteração invalida a assinatura
  const v = await verifyPaddleSignature(raw, request.headers.get('paddle-signature'), env.PADDLE_WEBHOOK_SECRET);
  if (!v.ok) return json({ error: 'invalid_signature', reason: v.reason }, 401);

  let ev: PaddleEvent;
  try { ev = JSON.parse(raw) as PaddleEvent; } catch { return json({ error: 'bad_json' }, 400); }

  const store = new SupabasePaddleStore(new Supabase(env), paddleEnvName(env));
  const r = await handlePaddleEvent(ev, store);
  // armazenamento indisponível (ex.: migração 0004 por aplicar): nada foi guardado, 503 para a Paddle repetir.
  // O código de erro vai para o registo (sem payload nem dados pessoais).
  if (r.status === 'unavailable') { console.error('paddle_webhook_storage_unavailable', JSON.stringify({ reason: r.detail })); return json({ received: false, error: 'storage_unavailable' }, 503); }
  // identidades em conflito: nada foi atribuído. Registo estruturado (só identificadores opacos, sem payload nem e-mails) para investigar;
  // na BD o evento fica em paddle_events com error='CONFLICT:…' e processed=false. 200 para a Paddle não repetir em ciclo.
  if (r.status === 'conflict') {
    console.error('paddle_identity_conflict', JSON.stringify({ code: r.detail, eventId: ev.event_id, eventType: ev.event_type, ...r.info }));
    return json({ received: true, result: 'conflict' });
  }
  // erro → 500 para a Paddle repetir; tudo o resto → 200
  if (r.status === 'error') return json({ received: false }, 500);
  return json({ received: true, result: r.status });
};
