// Padrão de todos os modais: clicar fora fecha, como o Esc. O toque precisa começar e terminar fora,
// para não fechar quando a pessoa seleciona um texto e solta o mouse do lado de fora
const outside = (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDialogElement) || d.matches('.sheet, .ringing')) return null; // o menu Mais tem o fechar dele, e o alarme só fecha ao responder
  const r = d.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom ? d : null;
};

export function closeOnOutside() {
  let began = null;
  document.addEventListener('pointerdown', (e) => { began = outside(e); });
  document.addEventListener('click', (e) => { if (began && outside(e) === began) began.close(); began = null; });
}
