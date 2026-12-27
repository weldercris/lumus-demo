// Cor de cada banco, para reconhecer a conta de longe. Só cor e letras: nada de logotipo
export const BANKS = {
  Nubank: '#820ad1', 'Itaú': '#ec7000', Bradesco: '#cc092f', 'Banco do Brasil': '#f9dd16', Caixa: '#005ca9', Santander: '#ec0000', Inter: '#ff7a00', 'C6 Bank': '#242424', 'BTG Pactual': '#0b2859',
  PicPay: '#11a35a', 'Mercado Pago': '#009ee3', PagBank: '#1bb99a', Neon: '#0090b8', Next: '#00b45a', Sicoob: '#003641', Sicredi: '#3a8a22', Banrisul: '#0067b1', Safra: '#1c2c54', 'XP Investimentos': '#111111', 'Will Bank': '#ffd900',
};
const plain = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const KIND = { Dinheiro: '#10713f', Vale: '#b0561a', 'Poupança': '#0f6b6b', Investimento: '#5b2e91' };
export const bankColor = (w) => Object.entries(BANKS).find(([name]) => plain(name) === plain(w.bank))?.[1] || KIND[w.kind] || '#3d4a5c';
// Texto escuro em cima de cor clara
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1B1840' : '#fff';
}
