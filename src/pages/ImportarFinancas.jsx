import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, Undo2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { cents, isMonth, monthLabel, real } from '../lib/finance.js';
import { compare, LABELS, MAX_BYTES, parseSheets, payload } from '../lib/financeImport.js';
import { fmtDate } from '../lib/scope.js';
import { useSession } from '../session.js';
import { useConfirm } from '../components/Confirm.jsx';

const amount = (v) => (cents(v) === null ? 'sem valor' : real(cents(v)));
const shown = (field, v) => (field === 'amount' ? amount(v) : v === null || v === '' ? 'vazio' : field === 'due_date' ? fmtDate(v) : isMonth(v) ? monthLabel(v) : v);
const when = ({ table, row }) => {
  const m = table === 'debts' ? row.due : row.month;
  return [table === 'debts' ? 'Dívida' : 'Receita', m ? shown('due', m) : 'sem mês', row.installment && `${row.installment}/${row.installments}`, amount(row.amount)].filter(Boolean).join(' · ');
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const message = (e) => e?.message || 'Não deu certo. Tente de novo.';

function Group({ title, items, children, open }) {
  if (!items.length) return null;
  return <details className="panel fin-group" open={open}><summary>{title} ({items.length})</summary><ul className="fin-rows">{items.map(children)}</ul></details>;
}

// Aba Planilha de Finanças. load: lê tudo de novo, e falha se não conseguir
export default function ImportarFinancas({ data, load }) {
  const { people } = useSession();
  const [confirm, confirmModal] = useConfirm();
  const [file, setFile] = useState(null); // { name, parsed }
  const [choices, setChoices] = useState({});
  const [remove, setRemove] = useState([]);
  const [round, setRound] = useState(0); // campo de arquivo limpo: preenchido, ele segura a atualização do app (update.js)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const result = useMemo(() => data && file && compare({ ...data, debts: data.debts.filter((d) => !d.shopping) }, file.parsed, choices), [data, file, choices]);
  const waiting = result?.asks.filter((a) => !a.choice).length;
  // Uma escolha nova pode tirar um item da lista dos que faltam: só vale o que ainda está nela
  const gone = result ? remove.filter((id) => result.missing.some((m) => m.row.id === id)) : [];
  const changes = result ? result.added.length + result.changed.length + gone.length : 0;

  const run = async (work) => {
    setBusy(true); setError(''); setDone('');
    try { await work(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const close = () => { setFile(null); setChoices({}); setRemove([]); };
  const finish = () => { close(); setRound((n) => n + 1); };
  const choose = (picked) => run(async () => {
    close();
    if (!/\.xlsx$/i.test(picked.name)) throw new Error('Escolha um arquivo do Excel (.xlsx).');
    if (picked.size > MAX_BYTES) throw new Error('O arquivo passa de 5 MB.');
    const { default: read } = await import('read-excel-file/browser');
    let sheets;
    try { sheets = await read(picked); } catch { throw new Error('Não consegui ler este arquivo. Ele precisa ser uma planilha .xlsx sem senha.'); }
    const parsed = parseSheets(sheets);
    await load();
    setFile({ name: picked.name, parsed });
  });
  const save = async () => {
    const parts = [plural(result.added.length, 'item novo', 'itens novos'), plural(result.changed.length, 'alterado', 'alterados'), gone.length && plural(gone.length, 'apagado', 'apagados')].filter(Boolean);
    if (!(await confirm({ title: 'Importar a planilha?', text: `${parts.join(', ')}. Dá para desfazer depois.`, action: 'Importar' }))) return;
    await run(async () => {
      await api.rpc('finance_import', { p_version: data.version, p_file: file.name, ...payload(result), p_remove: gone });
      finish();
      await load();
      setDone('Planilha importada.');
    });
  };
  const undo = async (item) => {
    if (!(await confirm({ title: 'Desfazer esta importação?', text: 'As dívidas e receitas voltam a ficar como estavam antes dela.', action: 'Desfazer' }))) return;
    await run(async () => { await api.rpc('finance_undo_import', { p_id: item.id }); finish(); await load(); setDone('Importação desfeita.'); });
  };

  return (
    <>
      <h2>Importar do Excel</h2>
      <p className="muted">Traga dívidas e receitas de uma planilha. Primeiro você confere, e só depois a planilha é gravada.</p>
      <label className="btn lime fin-file" style={{ alignSelf: 'flex-start' }}>
        <FileSpreadsheet aria-hidden size={20} /> {busy ? 'Aguarde…' : 'Escolher planilha (.xlsx)'}
        <input key={round} type="file" accept=".xlsx" disabled={busy || !data} onClick={(e) => { e.target.value = ''; }} onChange={(e) => e.target.files[0] && choose(e.target.files[0])} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      {done && <p role="status" className="notice">{done} <Link to="/area/financas/resumo">Ver o resumo</Link></p>}

      {result && (
        <section aria-label="Conferência">
          <h2>Conferência de {file.name}</h2>
          <div className="panel"><dl>
            {[['Novos', result.added], ['Alterados', result.changed], ['Iguais', result.same], ['Com erro', result.errors], ['Só no Lumus', result.missing]].map(([label, list]) => <div key={label}><dt>{label}</dt><dd>{list.length}</dd></div>)}
          </dl></div>
          <Group title="Com erro" items={result.errors} open>{(e) => <li key={`${e.sheet}:${e.line}:${e.reason}`}><strong>{e.sheet ? `${e.sheet}, linha ${e.line}` : 'Arquivo'}</strong><span>{e.reason}</span></li>}</Group>
          <Group title="Qual é o item certo?" items={result.asks} open>{(a) => {
            const key = `${a.row.sheet}:${a.row.line}`;
            return (
              <li key={key}><label>{a.row.title}<small>{when(a)} · {a.row.sheet}, linha {a.row.line}</small>
                <select value={a.choice} onChange={(e) => setChoices({ ...choices, [key]: e.target.value })}>
                  <option value="">Escolha…</option>
                  <option value="novo">É um item novo</option>
                  {a.candidates.map((c) => <option key={c.id} value={c.id}>{[c.title, amount(c.amount), c.period, c.status, c.notes?.slice(0, 40)].filter(Boolean).join(' · ')}</option>)}
                </select></label></li>
            );
          }}</Group>
          <Group title="Alterados" items={result.changed} open>{(c) => (
            <li key={c.before.id}><strong>{c.row.title}</strong><small>{when({ table: c.table, row: c.before })}</small>
              {c.fields.map((f) => <span key={f}>{LABELS[f]}: <del>{shown(f, c.before[f])}</del> → <strong>{shown(f, c.row[f])}</strong></span>)}</li>
          )}</Group>
          <Group title="Novos" items={result.added}>{(n) => <li key={`${n.row.sheet}:${n.row.line}`}><strong>{n.row.title}</strong><small>{when(n)}</small></li>}</Group>
          <Group title="Estão no Lumus, mas não no arquivo" items={result.missing} open>{(m) => (
            <li key={m.row.id}><label className="inline"><input type="checkbox" checked={gone.includes(m.row.id)} onChange={(e) => setRemove(e.target.checked ? [...gone, m.row.id] : gone.filter((id) => id !== m.row.id))} />
              <span>Apagar {m.row.title}<br /><small>{when(m)}</small></span></label></li>
          )}</Group>
          {result.errors.length > 0 && <p className="error">Corrija na planilha as linhas com erro e escolha o arquivo de novo. Nada foi gravado.</p>}
          {!result.errors.length && waiting > 0 && <p className="muted">Falta escolher {plural(waiting, 'item', 'itens')} acima.</p>}
          {!result.errors.length && !waiting && !changes && <p className="notice">Está tudo igual ao Lumus. Não há nada para importar.</p>}
          <div className="actions">
            <button type="button" className="btn ghost" disabled={busy} onClick={finish}>Cancelar</button>
            {changes > 0 && <button type="button" className="btn" disabled={busy || result.errors.length > 0 || waiting > 0} onClick={save}>Importar</button>}
          </div>
        </section>
      )}

      {data?.imports.length > 0 && !result && (
        <section className="panel"><h2>Últimas importações</h2>
          <ul className="fin-rows">{data.imports.map((m) => (
            <li key={m.id}><div className="fin-undo"><div><strong>{m.file_name}</strong><br />
              <small>{new Date(m.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}, {people.find((p) => p.id === m.created_by)?.name}: {plural(m.added, 'novo', 'novos')}, {plural(m.changed, 'alterado', 'alterados')}, {plural(m.removed, 'apagado', 'apagados')}</small></div>
              {m.undone_at ? <small>Desfeita</small> : <button type="button" className="link" disabled={busy} onClick={() => undo(m)}><Undo2 aria-hidden size={16} /> Desfazer</button>}</div></li>
          ))}</ul>
        </section>
      )}
      {confirmModal}
    </>
  );
}
