import { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { shrink } from '../lib/photo.js';
import { useSession } from '../session.js';
import Avatar from './Avatar.jsx';
import { useConfirm } from './Confirm.jsx';

// Escolher já salva. run mostra o resultado no topo dos Ajustes
export default function PhotoField({ run }) {
  const { user, partner, reload } = useSession();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmModal] = useConfirm();
  const save = async (fn, ok) => { setBusy(true); await run(async () => { await fn(); await reload(); }, ok); setBusy(false); };
  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // escolher a mesma foto de novo também conta
    if (file) save(async () => api.upsert('avatars', { user_id: user.id, image: await shrink(file) }), 'Foto salva.');
  };
  const remove = async () => {
    if (await confirm({ title: 'Remover sua foto?', text: 'No lugar dela aparece a inicial do seu nome.', action: 'Remover' })) save(() => api.remove('avatars', user.id, 'user_id'), 'Foto removida.');
  };
  return (
    <div className="photo-field">
      <Avatar person={user} size={88} />
      <div>
        <div className="photo-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={() => input.current.click()}><Camera aria-hidden size={18} /> {busy ? 'Salvando…' : user.photo ? 'Trocar foto' : 'Escolher foto'}</button>
          {user.photo && <button type="button" className="btn ghost" disabled={busy} onClick={remove}><Trash2 aria-hidden size={18} /> Remover</button>}
        </div>
        <small className="muted">Aparece para você{partner ? ` e para ${partner.name}` : ''}. O centro da imagem é o que fica.</small>
      </div>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Foto de perfil" onChange={pick} />
      {confirmModal}
    </div>
  );
}
