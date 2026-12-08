#!/usr/bin/env node
/** Añade al index.html exportado las etiquetas de la PWA (manifiesto, iconos, color). */
import { readFileSync, writeFileSync } from 'node:fs';

const file = `${process.argv[2] || 'dist'}/index.html`;
let html = readFileSync(file, 'utf8');
const tags = [
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<meta name="theme-color" content="#070A12">',
  '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<meta name="apple-mobile-web-app-title" content="Órbita">',
  '<meta name="description" content="Recordatorios con asistente por voz, calendario y avisos.">',
].join('');
if (!html.includes('rel="manifest"')) html = html.replace('</head>', `${tags}</head>`);
html = html.replace(/<meta name="viewport" content="([^"]*)"/, (m, c) => (c.includes('viewport-fit') ? m : `<meta name="viewport" content="${c}, viewport-fit=cover"`));
writeFileSync(file, html);
console.log('PWA: etiquetas añadidas a', file);
