/** Rodapé com as páginas públicas (URLs reais, páginas estáticas) e contacto. */
const LINKS: [string, string][] = [['/precos', 'Preços'], ['/termos', 'Termos'], ['/privacidade', 'Privacidade'], ['/reembolso', 'Reembolso'], ['/contacto', 'Contacto']];

export function SiteFooter() {
  return (
    <footer className="sitefoot">
      <nav aria-label="Informação legal e contacto">
        {LINKS.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>
      <p>Pagamentos processados pela Paddle, vendedor oficial (Merchant of Record).</p>
    </footer>
  );
}

/** Aviso mostrado antes do checkout: renovação, cancelamento, pagamento e documentos. */
export function CheckoutNotice({ price }: { price: string | null }) {
  return (
    <div className="chk-note" role="note">
      <p><strong>Antes de subscrever</strong></p>
      <ul>
        <li>{price ? `${price}/mês, ` : ''}renova automaticamente todos os meses até cancelar.</li>
        <li>Cancele quando quiser em “Cancelar subscrição” (Customer Portal da Paddle). Mantém o VIP até ao fim do período já pago.</li>
        <li>Pagamento processado pela Paddle, vendedor oficial (Merchant of Record), que trata das faturas e dos impostos.</li>
      </ul>
      <p className="fine"><a href="/termos" target="_blank" rel="noopener noreferrer">Termos</a> · <a href="/reembolso" target="_blank" rel="noopener noreferrer">Reembolso</a> · <a href="/privacidade" target="_blank" rel="noopener noreferrer">Privacidade</a> · <a href="/precos" target="_blank" rel="noopener noreferrer">Preços</a></p>
    </div>
  );
}
