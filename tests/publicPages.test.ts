import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_CATALOG } from '../shared/features';
import { PAGES, buildPages } from '../content/pages';
import { esc, hasPlaceholders, renderAll, renderPage } from '../content/render';
import { LEGAL_STATUS, SELLER, VIP_MONTHLY } from '../content/seller';

const pages = Object.fromEntries(renderAll().map((p) => [p.file.replace('.html', ''), p.html]));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('existem as cinco páginas públicas com URLs reais', () => {
  assert.deepEqual(PAGES.map((p) => p.path), ['/precos', '/termos', '/privacidade', '/reembolso', '/contacto']);
  assert.deepEqual(Object.keys(pages).sort(), ['contacto', 'precos', 'privacidade', 'reembolso', 'termos']);
});

test('todas têm o rodapé com os links das cinco páginas e a nota da Paddle', () => {
  for (const [name, html] of Object.entries(pages)) {
    const foot = html.slice(html.indexOf('<footer'));
    for (const href of ['/precos', '/termos', '/privacidade', '/reembolso', '/contacto']) assert.ok(foot.includes(`href="${href}"`), `${name} sem ${href}`);
    assert.match(foot, /Paddle/);
    assert.match(html, /<html lang="pt-PT">/);
    assert.match(html, /<title>[^<]+· Sound Smooth<\/title>/);
    assert.match(html, /rel="canonical" href="https:\/\/sound-smooth\.pages\.dev\//);
  }
});

test('preços: FREE gratuito, VIP 5,99 USD/mês, renovação automática, cancelamento pelo portal', () => {
  const t = text(pages.precos);
  assert.match(t, /Gratuito/);
  assert.ok(t.includes(VIP_MONTHLY.label) && t.includes('/mês'));
  assert.match(t, /Renovação automática/i);
  assert.match(t, /Customer Portal/);
  assert.match(t, /Merchant of Record/);
  assert.match(t, /impostos/);
  assert.doesNotMatch(t, /\banual\b/i); // o VIP Anual não é vendido
});

test('preços: só funcionalidades realmente disponíveis, vindas do catálogo', () => {
  const t = text(pages.precos);
  for (const f of FEATURE_CATALOG.filter((x) => x.status === 'available')) assert.ok(t.includes(esc(f.label).replace(/&quot;/g, '"')) || t.includes(f.label), `falta: ${f.label}`);
  for (const f of FEATURE_CATALOG.filter((x) => x.status !== 'available')) assert.ok(!t.includes(f.label), `anuncia o que não existe: ${f.label}`);
  assert.doesNotMatch(t, /em breve/i);
});

test('conteúdo: nenhum dado legal inventado e placeholders visíveis', () => {
  assert.equal(SELLER.country, 'Angola');
  // se ainda houver campos por preencher, aparecem destacados
  if (hasPlaceholders()) assert.match(Object.values(pages).join(' '), /<mark class="ph">\[PREENCHER:/);
  for (const name of ['termos', 'privacidade', 'reembolso', 'contacto']) assert.match(pages[name], /Rascunho para revisão/, `${name} sem aviso de rascunho`);
  // só aparecem os e-mails que estão em SELLER (nenhum inventado)
  const allowed = [SELLER.supportEmail, SELLER.privacyEmail].filter((v) => /@/.test(v));
  const found = new Set(text(Object.values(pages).join(' ')).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []);
  for (const e of found) assert.ok(allowed.includes(e), `e-mail que não vem de SELLER: ${e}`);
});

test('reembolso: remete para a Paddle e para a lei, sem inventar prazos nem garantias', () => {
  // o prazo de resposta do suporte (SELLER.supportHours) não é um prazo de reembolso
  const t = text(pages.reembolso).split(SELLER.supportHours).join(' ').split(SELLER.supportHours.toLowerCase()).join(' ');
  assert.match(t, /Paddle/);
  assert.match(t, /direitos/i);
  assert.match(t, /Merchant of Record/);
  assert.doesNotMatch(t, /\b\d+\s*(dias|days)\b/i);
  assert.doesNotMatch(t, /garantia|100\s*%|dinheiro de volta/i);
  assert.match(pages.reembolso, /href="https:\/\/www\.paddle\.com\/legal\/buyer-terms"/);
});

test('termos e privacidade descrevem o que existe: processamento local, serviços externos e planos', () => {
  const term = text(pages.termos), priv = text(pages.privacidade);
  assert.match(term, /renova automaticamente/);
  assert.match(term, /Cancelar subscrição/);
  assert.match(term, /no seu navegador/);
  for (const svc of ['Supabase', 'Cloudflare', 'Paddle', 'LRCLIB', 'iTunes', 'Google Fonts']) assert.ok(priv.includes(svc), `privacidade sem ${svc}`);
  assert.match(priv, /não são enviados para os nossos servidores/);
  assert.match(priv, /localStorage/);
});

test('páginas estáticas não carregam scripts nem recursos de terceiros', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.doesNotMatch(html, /<script/i, name);
    assert.doesNotMatch(html, /(src|href)="https?:\/\/(?!www\.paddle\.com|paddle\.com|sound-smooth\.pages\.dev)/, `${name}: recurso externo`);
  }
});

test('HTML: texto é escapado (sem injeção)', () => {
  const html = renderPage({ ...PAGES[1], sections: [{ h: '<img src=x onerror=1>', p: ['a & b <b>'] }] });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('a &amp; b &lt;b&gt;'));
});

test('estado legal: só pode ser "final" sem placeholders', () => {
  if (LEGAL_STATUS === 'final') assert.equal(hasPlaceholders(), false, 'há [[PREENCHER]] numa versão marcada como final');
  else assert.equal(LEGAL_STATUS, 'draft');
});

/** Muda SELLER temporariamente e repõe no fim. */
function withSeller<T>(patch: Partial<typeof SELLER>, fn: () => T): T {
  const old = { ...SELLER };
  Object.assign(SELLER, patch);
  try { return fn(); } finally { Object.assign(SELLER, old); }
}
const renderWith = (patch: Partial<typeof SELLER>) => withSeller(patch, () => Object.fromEntries(buildPages().map((p) => [p.path.slice(1), renderPage(p)])));

test('campos opcionais vazios (NIF e lei aplicável) são omitidos, sem frases vazias nem "()"', () => {
  const r = renderWith({ taxId: '', governingLaw: '' });
  const all = text(Object.values(r).join(' '));
  assert.doesNotMatch(all, /Identificação fiscal/);
  assert.doesNotMatch(all, /Lei aplicável/);
  assert.doesNotMatch(all, /\(\s*\)/);
  assert.match(text(r.privacidade), /nos termos da lei aplicável\. Escreva/);
  assert.match(text(r.termos), /10\. Alterações a estes termos/); // numeração sem buraco
});

test('campos opcionais preenchidos aparecem', () => {
  const r = renderWith({ taxId: 'NIF-TESTE', governingLaw: 'Lei de teste' });
  assert.match(text(r.termos), /Identificação fiscal: NIF-TESTE/);
  assert.match(text(r.termos), /10\. Lei aplicável/);
  assert.match(text(r.termos), /11\. Alterações/);
  assert.match(text(r.contacto), /Identificação fiscal: NIF-TESTE/);
  assert.match(text(r.privacidade), /\(Lei de teste\)/);
});

test('prazo de resposta: a maiúscula inicial não passa para o meio da frase', () => {
  const r = renderWith({ supportHours: 'Até 3 dias úteis' });
  assert.match(text(r.reembolso), /Responderemos até 3 dias úteis\./);
  assert.match(text(r.contacto), /Prazo de resposta: Até 3 dias úteis/);
});

test('o estado legal continua em rascunho enquanto houver campos por preencher', () => {
  assert.equal(LEGAL_STATUS, 'draft');
  assert.match(pages.termos, /Rascunho para revisão/);
});

test('a morada real nunca é publicada; só a morada pública, se existir', () => {
  const secret = 'Rua Secreta 123, Bairro Teste';
  const off = renderWith({ address: secret, addressPublic: '' });
  assert.ok(!Object.values(off).join(' ').includes('Secreta'), 'morada real vazou');
  assert.doesNotMatch(text(Object.values(off).join(' ')), /Morada:/);
  const on = renderWith({ address: secret, addressPublic: 'Luanda, Angola' });
  assert.ok(!Object.values(on).join(' ').includes('Secreta'));
  for (const n of ['termos', 'privacidade', 'contacto']) assert.match(text(on[n]), /Morada: Luanda, Angola/, n);
  for (const n of ['precos', 'reembolso']) assert.doesNotMatch(text(on[n]), /Morada/, n);
});

test('privacidade: idade mínima 18 anos e conservação descrita sem prazos inventados', () => {
  const t = text(pages.privacidade);
  assert.match(t, /maiores de 18 anos/);
  assert.match(t, /Enquanto a conta existir/);
  assert.doesNotMatch(t, /\b(?!18\b)\d+\s*(meses|anos)\b/); // nenhum outro prazo inventado
});

test('lei aplicável: República de Angola, sem tribunal', () => {
  assert.equal(SELLER.governingLaw, 'República de Angola');
  assert.match(text(pages.termos), /10\. Lei aplicável República de Angola/);
  assert.doesNotMatch(text(pages.termos), /tribunal|foro/i);
});

test('privacidade: o que acontece à eliminação da conta descreve o comportamento real', () => {
  const t = text(pages.privacidade);
  assert.match(t, /Quando a conta é eliminada, são removidos/);
  for (const k of ['preferências', 'ligação entre a conta e o seu cliente na Paddle', 'registos da subscrição', 'concessões de plano']) assert.ok(t.includes(k), `falta: ${k}`);
  assert.match(t, /permanecem, sem ligação à conta/);
  for (const k of ['registos de transações', 'eventos de faturação recebidos da Paddle', 'registo de ações administrativas', 'registos operacionais', 'Conta → Segurança e privacidade → Eliminar conta', 'só fica disponível quando a Paddle der a subscrição como terminada', 'sem nome, e-mail, morada nem identificador interno']) assert.ok(t.includes(k), `falta: ${k}`);
  assert.match(t, /Os registos de transações e de faturação não são eliminados automaticamente/);
  assert.match(t, /não cancela a subscrição por si/);
  assert.match(t, /continua ativa, com VIP, até ao fim do período já pago/);
  // o texto já não diz que os eventos ficam completos nem que a auditoria mantém o motivo
  assert.doesNotMatch(t, /guardados tal como foram recebidos|o motivo indicado/);
  // as subscrições são removidas, não conservadas
  assert.doesNotMatch(t, /registos de pagamento e de subscrição são conservados/);
});
