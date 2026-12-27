import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Lumus Demo (--mode demo): o mesmo app com dados inventados, sem banco e sem ler o .env
// A página “por dentro” (gerada por docs/estudo/gerar.mjs) só existe na demo, em /por-dentro.html
const inside = { 'por-dentro.html': 'src/demo/por-dentro.html', ...Object.fromEntries([400, 600, 700, 800].map((w) => [`fonte-${w}.woff2`, `node_modules/@fontsource/gabarito/files/gabarito-latin-${w}-normal.woff2`])) };
const demo = {
  name: 'lumus-demo',
  configureServer({ middlewares }) { for (const [name, file] of Object.entries(inside)) middlewares.use(`/${name}`, (req, res) => { res.setHeader('Content-Type', name.endsWith('.html') ? 'text/html; charset=utf-8' : 'font/woff2'); res.end(readFileSync(file)); }); },
  transformIndexHtml: (html) => html.replace('<title>Lumus</title>', '<title>Lumus Demo</title>'),
  writeBundle({ dir }) {
    rmSync(`${dir}/oauth`, { recursive: true, force: true }); // só serve com banco
    for (const [name, file] of Object.entries(inside)) copyFileSync(file, `${dir}/${name}`);
    const file = `${dir}/manifest.webmanifest`;
    writeFileSync(file, readFileSync(file, 'utf8').replace('"name":"Lumus","short_name":"Lumus"', '"name":"Lumus Demo","short_name":"Lumus Demo"'));
  },
};

export default defineConfig(({ mode }) => {
  const on = mode === 'demo';
  return {
    plugins: [react(), ...(on ? [demo] : [])],
    define: { 'import.meta.env.VITE_DEMO': JSON.stringify(on ? '1' : '') },
    ...(on && { envDir: false, build: { outDir: 'dist-demo', emptyOutDir: true } }),
  };
});
