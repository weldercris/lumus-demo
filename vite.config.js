import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Lumus Demo (--mode demo): o mesmo app com dados inventados, sem banco e sem ler o .env
const demo = {
  name: 'lumus-demo',
  transformIndexHtml: (html) => html.replace('<title>Lumus</title>', '<title>Lumus Demo</title>'),
  writeBundle({ dir }) {
    rmSync(`${dir}/oauth`, { recursive: true, force: true }); // só serve com banco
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
