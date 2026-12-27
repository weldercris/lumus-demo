import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { CHANGELOG, markSeen } from '../lib/changelog.js';
import { fmtDate } from '../lib/scope.js';

export default function Novidades() {
  useEffect(markSeen, []);
  return (
    <>
      <h1>Novidades</h1>
      <Link className="btn ghost tour-link" data-guide="refazer-tour" to="/tour"><Compass aria-hidden size={20} /> Fazer o tour do Lumus</Link>
      <p className="muted">O que mudou no Lumus, da versão mais nova para a mais antiga.</p>
      {CHANGELOG.map((v) => (
        <section key={v.version} className="panel release" data-guide="novidade">
          <h2>{v.title}</h2>
          <small>Versão {v.version} · {fmtDate(v.date)}</small>
          <ul>{v.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
    </>
  );
}
