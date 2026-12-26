import { useState } from 'react';
import { isDemo } from '../lib/api.js';

// Código de convite, que aparece uma vez só. O WhatsApp abre com o texto pronto; quem envia é a pessoa
export default function CodeCard({ code, name, phone }) {
  const [copied, setCopied] = useState(false);
  const text = `Oi, ${name}! Seu acesso ao Lumus está pronto. Entre em ${location.origin}, toque em "Primeiro acesso, com código", digite este telefone e o código ${code}. Ele vale por 7 dias e só uma vez.`;
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } };
  return (
    <>
      <p className="code">{code}</p>
      <p className="muted">Entregue só para {name}. O código vale por 7 dias, uma vez, e não aparece de novo aqui.</p>
      <div className="chips">
        {!isDemo && <a className="btn" href={`https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>}
        <button type="button" className="btn ghost" onClick={copy}>{copied ? 'Copiado' : 'Copiar mensagem'}</button>
      </div>
    </>
  );
}
