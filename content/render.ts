// Gera o HTML estático das páginas públicas (sem JavaScript, sem recursos de terceiros).
import { PAGES, buildPages, freeFeatures, vipFeatures, type PageDef, type Section } from './pages';
import { LEGAL_STATUS, SELLER, SITE, VIP_MONTHLY } from './seller';

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escapa e destaca os placeholders. */
const rich = (s: string): string => esc(s).replace(/\[\[PREENCHER:([^\]]*)\]\]/g, '<mark class="ph">[PREENCHER:$1]</mark>');

export const hasPlaceholders = (): boolean => {
  return /\[\[PREENCHER:/.test(JSON.stringify([buildPages(), SELLER]));
};
const isDraft = (): boolean => LEGAL_STATUS === 'draft' || hasPlaceholders();

const isExt = (h: string) => /^https?:/.test(h);
const link = (l: { href: string; text: string }) => `<a href="${esc(l.href)}"${isExt(l.href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(l.text)}</a>`;

const section = (s: Section): string =>
  `<section>${s.h ? `<h2>${esc(s.h)}</h2>` : ''}${(s.p ?? []).map((t) => `<p>${rich(t)}</p>`).join('')}${s.ul ? `<ul>${s.ul.map((t) => `<li>${rich(t)}</li>`).join('')}</ul>` : ''}${s.links ? `<p class="lk">${s.links.map(link).join(' · ')}</p>` : ''}</section>`;

const header = (cur: string): string => `<header class="top"><div class="wrap">
<a class="brand" href="/" aria-label="${SITE.name}"><img src="/logo-2.png" alt="${SITE.name}" width="132" height="44"></a>
<nav aria-label="Principal">${PAGES.map((p) => `<a href="${p.path}"${p.path === cur ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('')}</nav>
<a class="btn" href="/">Abrir a app</a></div></header>`;

export const footer = (): string => `<footer class="foot"><div class="wrap">
<nav aria-label="Informação legal e contacto">${PAGES.map((p) => `<a href="${p.path}">${esc(p.nav)}</a>`).join('')}</nav>
<p>© ${esc(SITE.name)} · Pagamentos processados pela Paddle, vendedor oficial (Merchant of Record).</p></div></footer>`;

const draftBanner = (): string => isDraft()
  ? `<p class="draft" role="note"><strong>Rascunho para revisão.</strong> Este texto é preliminar${hasPlaceholders() ? ' e contém campos por preencher, assinalados <mark class="ph">[PREENCHER]</mark>' : ' e ainda não foi revisto por um profissional'}. Não constitui aconselhamento jurídico.</p>` : '';

const pricingBody = (): string => {
  const free = freeFeatures(), vip = vipFeatures();
  const li = (a: string[]) => a.map((t) => `<li>${esc(t)}</li>`).join('');
  return `<div class="plans">
<article class="plan"><h2>FREE</h2><p class="price"><strong>Gratuito</strong></p><p class="sub">Sem cartão. Sem prazo.</p><ul>${li(free)}</ul><a class="btn" href="/">Começar grátis</a></article>
<article class="plan feat"><span class="badge">Recomendado</span><h2>VIP Mensal</h2><p class="price"><strong>${VIP_MONTHLY.label}</strong><span>/mês</span></p><p class="sub">Renovação automática mensal até cancelar.</p><ul><li>Tudo do plano FREE</li>${li(vip)}</ul><a class="btn primary" href="/#/conta/plano">Subscrever o VIP</a><p class="fine">Precisa de iniciar sessão para subscrever. O valor final, com impostos, é mostrado no checkout antes de pagar.</p></article></div>
<section class="info"><h2>Como funciona a subscrição</h2><ul>
<li><strong>Renovação automática.</strong> O VIP Mensal é cobrado todos os meses, ao mesmo preço, até ser cancelado.</li>
<li><strong>Cancelar.</strong> Em Conta → Plano → Cancelar subscrição, no Customer Portal da Paddle. Mantém o VIP até ao fim do período já pago e não é cobrado de novo.</li>
<li><strong>Pagamentos.</strong> Processados pela Paddle, vendedor oficial (Merchant of Record), que trata também das faturas e dos impostos aplicáveis.</li>
<li><strong>Reembolsos.</strong> Seguem a política da Paddle e os seus direitos legais. Ver a <a href="/reembolso">Política de Reembolso</a>.</li>
<li><strong>Exportação.</strong> O MP4 é gerado no seu dispositivo; a qualidade disponível depende do navegador e do aparelho.</li></ul>
<p class="lk"><a href="/termos">Termos de Serviço</a> · <a href="/privacidade">Política de Privacidade</a> · <a href="/reembolso">Política de Reembolso</a> · <a href="/contacto">Contacto</a></p></section>`;
};

export function renderPage(p: PageDef): string {
  const body = p.path === '/precos' ? pricingBody() : p.sections.map(section).join('');
  return `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)} · ${SITE.name}</title><meta name="description" content="${esc(p.description)}">
<meta name="theme-color" content="#0E0B1D"><link rel="canonical" href="${SITE.url}${p.path}"><link rel="icon" href="/logo.png"><link rel="stylesheet" href="/pages.css"></head>
<body>${header(p.path)}<main class="wrap"><h1>${esc(p.title)}</h1><p class="lead">${esc(p.lead)}</p>${p.legal ? draftBanner() : p.path === '/contacto' ? draftBanner() : ''}${body}${p.legal ? `<p class="upd">Última atualização: ${esc(SELLER.updated)}</p>` : ''}</main>${footer()}</body></html>
`;
}

/** nome do ficheiro em public/: /precos → precos.html (o Cloudflare Pages serve em /precos) */
export const fileOf = (p: PageDef): string => `${p.path.slice(1)}.html`;
export const renderAll = (): { file: string; html: string }[] => buildPages().map((p) => ({ file: fileOf(p), html: renderPage(p) }));
