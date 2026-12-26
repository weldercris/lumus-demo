import { useEffect } from 'react';
import { CHANGELOG, markSeen } from '../lib/changelog.js';
import { fmtDate } from '../lib/scope.js';

export default function Novidades() {
  useEffect(markSeen, []);
  return (
    <>
      <h1>Novidades</h1>
      <p className="muted">O que mudou no Lumus, da versão mais nova para a mais antiga.</p>
      {CHANGELOG.map((v) => (
        <section key={v.version} className="panel release">
          <h2>{v.title}</h2>
          <small>Versão {v.version} · {fmtDate(v.date)}</small>
          <ul>{v.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </section>
      ))}
    </>
  );
}
