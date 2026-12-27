import { useState } from 'react';
import { X } from 'lucide-react';
import './demowelcome.css';

const KEY = 'lumus-demo-boas-vindas';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

// Só na demonstração: recebe quem chega e leva à página que mostra como o app foi feito
export default function DemoWelcome() {
  const [open, setOpen] = useState(() => !seen());
  if (!open) return null;
  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* sem armazenamento, volta na próxima visita */ } setOpen(false); };
  return (
    <section className="demo-welcome" aria-labelledby="boas-vindas">
      <button type="button" className="demo-welcome-close" aria-label="Fechar boas-vindas" onClick={close}><X aria-hidden size={22} /></button>
      <h2 id="boas-vindas">Boas-vindas à Lumus Demo</h2>
      <p>Um app para organizar a vida a dois. Mexa à vontade: Ana, Leo e todos os dados são inventados, e o que você mudar fica só neste navegador.</p>
      <a className="btn" href="/por-dentro.html">Ver como foi feito</a>
    </section>
  );
}
