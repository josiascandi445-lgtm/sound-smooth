import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BillingError, explainBillingError } from '../src/saas/paddle';

const err = (message: string, reason?: { kind: string; status: number; code: string; requestId?: string }) => new BillingError(message, 502, reason);

test('interface: mostra sempre o código real da Paddle', () => {
  const t = explainBillingError(err('checkout_failed', { kind: 'permission', status: 403, code: 'forbidden', requestId: 'req_1' }));
  assert.match(t, /permissões/);
  assert.match(t, /403 forbidden/);
  assert.match(t, /req_1/);
});

test('interface: só afirma "Default payment link" quando o código da Paddle o diz', () => {
  assert.match(explainBillingError(err('checkout_failed', { kind: 'configuration', status: 400, code: 'transaction_default_checkout_url_not_set' })), /Default payment link/);
  assert.doesNotMatch(explainBillingError(err('checkout_failed', { kind: 'permission', status: 403, code: 'forbidden' })), /Default payment link/);
  assert.doesNotMatch(explainBillingError(err('checkout_failed', { kind: 'authentication', status: 401, code: 'authentication_failed' })), /Default payment link/);
});

test('interface: categorias e erros do nosso backend', () => {
  assert.match(explainBillingError(err('checkout_failed', { kind: 'network', status: 0, code: 'network_error' })), /contactar a Paddle/);
  assert.match(explainBillingError(err('checkout_failed', { kind: 'not_found', status: 404, code: 'not_found' })), /preço/);
  assert.match(explainBillingError(err('checkout_failed', { kind: 'configuration', status: 0, code: 'api_key_env_mismatch' })), /chave/);
  assert.match(explainBillingError(err('price_not_configured')), /preço do VIP/);
  assert.match(explainBillingError(err('already_vip')), /já tem/i);
  assert.match(explainBillingError(new Error('x')), /Não foi possível iniciar o pagamento/);
  assert.match(explainBillingError(new Error('x'), 'portal'), /portal/);
});
