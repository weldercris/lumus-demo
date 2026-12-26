import { api } from './api.js';

const SIDE = 320;

// Corta o centro em um quadrado e reduz. Redesenhar também tira os dados da câmera, como o local da foto
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error('Não deu para abrir esta imagem. Escolha uma foto em JPG ou PNG.'); }
    const cut = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // fundo de imagem transparente
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - cut) / 2, (img.naturalHeight - cut) / 2, cut, cut, 0, 0, SIDE, SIDE);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

// Junta a foto a cada pessoa. Sem ela o app funciona igual, então uma falha aqui não impede de entrar
export async function withPhotos(people) {
  const list = await api.list('avatars', ['user_id', true]).catch(() => []);
  return people.map((p) => ({ ...p, photo: list.find((a) => a.user_id === p.id)?.image }));
}
