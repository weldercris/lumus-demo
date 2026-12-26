// Áudio das mensagens: formato, texto e arquivos já baixados
export const MAX_SECONDS = 300;

// MP4 primeiro: toca no iPhone e no Android. Os outros são reserva para navegador que não grava assim
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
export const pickType = (supports) => TYPES.find(supports) || '';
export const plainType = (type) => type.split(';')[0].trim().toLowerCase();
const EXT = { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
export const extOf = (type) => EXT[plainType(type)];
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const audioText = (seconds) => `Áudio (${clock(seconds)})`;

export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

const MIC = {
  NotAllowedError: 'O microfone está bloqueado. Libere nas permissões do navegador e tente de novo.',
  NotFoundError: 'Nenhum microfone encontrado neste aparelho.',
  NotReadableError: 'O microfone está em uso por outro aplicativo.',
};
export const micError = (e) => MIC[e?.name] || `Não gravou: ${e?.message || 'tente de novo'}`;

// Cada áudio é baixado uma vez, quando a pessoa toca, e vale até fechar a página
const urls = new Map();
export function audioUrl(path, fetchBlob) {
  if (!urls.has(path)) {
    const loading = fetchBlob(path).then((blob) => URL.createObjectURL(blob));
    urls.set(path, loading);
    loading.catch(() => urls.delete(path)); // sem internet: tenta de novo no próximo toque
  }
  return urls.get(path);
}
export const keepAudio = (path, blob) => urls.set(path, Promise.resolve(URL.createObjectURL(blob)));
export function forgetAudio(paths) {
  paths.forEach((p) => { urls.get(p)?.then(URL.revokeObjectURL, () => {}); urls.delete(p); });
}
