import { real } from '../lib/finance.js';

// Números em centavos viram reais; texto e links saem como estão. rows: a chave é a posição, porque a primeira coluna pode ser um link
export default function FinanceTable({ head, rows, foot }) {
  const line = (r) => r.map((c, i) => (i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i} className={c < 0 ? 'minus' : undefined}>{typeof c === 'number' ? real(c) : c}</td>));
  return (
    <div className="fin-table" tabIndex={0} role="region" aria-label={head[0]}>
      <table>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{line(r)}</tr>)}</tbody>
        {foot && <tfoot><tr>{line(foot)}</tr></tfoot>}
      </table>
    </div>
  );
}
