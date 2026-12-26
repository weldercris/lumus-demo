import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { money, today } from '../lib/scope.js';

// Check-up automático: soma os lançamentos do mês e do ano
export default function FinanceSummary({ version }) {
  const [rows, setRows] = useState([]);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [period, setPeriod] = useState('mes');
  useEffect(() => { api.list('transactions', ['date', false]).then(setRows).catch(() => {}); }, [version]);

  const prefix = period === 'mes' ? month : month.slice(0, 4);
  const inside = rows.filter((r) => r.date?.startsWith(prefix));
  const sum = (kind) => inside.filter((r) => r.kind === kind).reduce((a, r) => a + Math.round(Number(r.amount) * 100), 0) / 100;
  const income = sum('income');
  const expense = sum('expense');

  return (
    <div className="panel finance">
      <div className="chips">
        <button className="chip" aria-pressed={period === 'mes'} onClick={() => setPeriod('mes')}>Mês</button>
        <button className="chip" aria-pressed={period === 'ano'} onClick={() => setPeriod('ano')}>Ano</button>
        <input type="month" aria-label="Mês de referência" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </div>
      <dl>
        <div><dt>Entradas</dt><dd>{money(income)}</dd></div>
        <div><dt>Saídas</dt><dd>{money(expense)}</dd></div>
        <div><dt>Saldo</dt><dd>{money((Math.round(income * 100) - Math.round(expense * 100)) / 100)}</dd></div>
      </dl>
      <small className="muted">Lançamentos dos últimos 500 registros.</small>
    </div>
  );
}
