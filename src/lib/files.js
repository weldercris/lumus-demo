// Fotos e documentos: o que entra, como vai e como abre. Usado nas mensagens (chat-files) e nos registros (anexos)
import { api } from './api.js';

export const MAX_SIZE = 20 * 1024 * 1024;
const SIDE = 2400; // maior lado da foto: dá para ler um papel fotografado, com uma fração do tamanho
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
export const TYPES = {
  jpg: 'image/jpeg', gif: 'image/gif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
  docx: `${OFFICE}wordprocessingml.document`, xlsx: `${OFFICE}spreadsheetml.sheet`, pptx: `${OFFICE}presentationml.presentation`, odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
};
export const ACCEPT = ['image/*', ...Object.keys(TYPES).filter((x) => x !== 'jpg' && x !== 'gif').map((x) => `.${x}`)].join();

export const extOf = (name) => name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || '';
export const isImage = (name) => ['jpg', 'gif'].includes(extOf(name));
// O que vai no texto da mensagem quando não há legenda; é o que o aviso mostra
export const fileText = (path, name) => (isImage(path) ? 'Foto' : `Documento: ${name}`);
export const sizeText = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);
// Nome que cabe no banco, sem perder o formato
export const fitName = (name, ext) => { const base = name.replace(/\.[a-z0-9]+$/i, '').trim() || 'arquivo'; return `${base.slice(0, 190)}.${ext}`; };

// Formato final do arquivo, ou o motivo de não entrar
export function kindOf({ name, type, size }) {
  const ext = extOf(name);
  if (ext === 'gif' || type === 'image/gif') return 'gif';
  if (type.startsWith('image/') || /^(jpe?g|png|webp|heic|heif|bmp|avif)$/.test(ext)) return 'jpg';
  if (!TYPES[ext]) throw new Error(`“${name}” não é um formato aceito. Envie foto, PDF, Word, Excel, PowerPoint ou texto.`);
  if (!size) throw new Error(`“${name}” está vazio.`);
  return ext;
}

// Redesenhar reduz a foto e tira os dados da câmera, como o local onde foi feita
async function redraw(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error(`Não deu para abrir “${file.name}”. Envie a foto em JPG ou PNG.`); }
    const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // fundo de imagem transparente
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.85); });
    if (!blob) throw new Error(`Não deu para preparar “${file.name}”.`);
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

export async function prepare(file) {
  const ext = kindOf(file);
  const blob = ext === 'jpg' ? await redraw(file) : new Blob([file], { type: TYPES[ext] });
  if (blob.size > MAX_SIZE) throw new Error(`“${file.name}” passa de 20 MB.`);
  return { id: crypto.randomUUID(), blob, ext, name: fitName(file.name, ext), size: blob.size, url: isImage(`.${ext}`) ? URL.createObjectURL(blob) : '' };
}

// Copiar do Word ou do Excel leva junto uma imagem do texto: aí vale o texto
export const pastedFiles = (data) => (data?.getData('text/plain').trim() ? [] : [...(data?.files || [])]);

// No celular não há Ctrl+V, e o campo de texto não aceita foto pelo teclado: aqui o navegador entrega o que foi copiado
export const canReadClipboard = () => Boolean(navigator.clipboard?.read) && matchMedia('(pointer: coarse)').matches;
export async function clipboardPhotos() {
  let items;
  try { items = await navigator.clipboard.read(); } catch { throw new Error('O navegador não deixou ler a foto copiada. Use Foto ou documento.'); }
  const out = [];
  for (const item of items) { const type = item.types.find((x) => x.startsWith('image/')); if (type) out.push(new File([await item.getType(type)], 'foto.png', { type })); }
  if (!out.length) throw new Error('Nenhuma foto copiada. Copie a foto e tente de novo.');
  return out;
}

function click(href, name) { const a = document.createElement('a'); a.href = href; if (name) a.download = name; document.body.append(a); a.click(); a.remove(); }
// PDF abre em outra aba; o resto é baixado com o nome original. A aba nasce dentro do toque, senão o navegador bloqueia
export async function openFile(bucket, path, name) {
  const tab = extOf(path) === 'pdf' ? window.open('', '_blank') : null;
  if (tab) tab.opener = null;
  try {
    const url = await api.mediaUrl(bucket, path, tab ? undefined : name);
    if (tab) tab.location.replace(url); else click(url, name);
  } catch (e) { tab?.close(); throw new Error(`Não abriu o arquivo: ${e.message}`); }
}
