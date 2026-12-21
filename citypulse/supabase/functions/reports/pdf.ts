/**
 * Pinta un `ReportDoc` del dominio como PDF A4 con pdf-lib (JS puro: funciona en Deno y en
 * Node para las pruebas). Gráficos vectoriales dibujados aquí; fuentes estándar Helvetica
 * (WinAnsi): los caracteres no representables se sustituyen, nunca rompen el informe.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ReportBlock, ReportDoc } from '../../../packages/domain/src/index.ts';

const A4: [number, number] = [595.28, 841.89];
const M = 48; // margen
const W = A4[0] - 2 * M;
const ORANGE = rgb(0.96, 0.45, 0.09);
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.85, 0.85, 0.87);
const ZEBRA = rgb(0.965, 0.965, 0.97);

export interface ResolvedSource { ref: string; label: string }

const CITE = /\[((?:obs|est|opp|run|src):[^\]]+)\]/g;

/** Sustituye las citas `[obs:…, src:…]` por su número en la lista de fuentes. */
export function numberCitations(text: string, index: Map<string, number>): string {
  return text.replace(CITE, (_m, g: string) => {
    const nums = g.split(',').map((s) => index.get(s.trim())).filter((n): n is number => n !== undefined);
    return nums.length ? `[${[...new Set(nums)].sort((a, b) => a - b).join(', ')}]` : '';
  });
}

class Writer {
  page!: PDFPage;
  y = 0;
  pageNo = 0;
  private readonly safe = new Map<string, boolean>();
  constructor(readonly pdf: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, readonly header: string) { this.newPage(); }

  newPage() {
    this.page = this.pdf.addPage(A4);
    this.pageNo++;
    this.y = A4[1] - M;
    if (this.pageNo > 1) {
      this.page.drawText(this.clean(this.header, this.font), { x: M, y: A4[1] - 28, size: 8, font: this.font, color: MUTED });
      this.y -= 6;
    }
  }

  /** Deja sólo caracteres que la fuente puede codificar. */
  clean(text: string, font: PDFFont): string {
    let out = '';
    for (const ch of text.replace(/\s+/g, ' ')) {
      const key = ch;
      let ok = this.safe.get(key);
      if (ok === undefined) {
        try { font.widthOfTextAtSize(ch, 10); ok = true; } catch { ok = false; }
        this.safe.set(key, ok);
      }
      out += ok ? ch : ch === '≈' ? '~' : ch === '→' ? '->' : ch === '≥' ? '>=' : ch === '≤' ? '<=' : '?';
    }
    return out;
  }

  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const words = this.clean(text, font).split(' ');
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) <= width) { line = t; continue; }
      if (line) lines.push(line);
      // Palabra más larga que la línea (p. ej. un identificador): se corta.
      let rest = w;
      while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
        let n = rest.length;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        lines.push(rest.slice(0, n)); rest = rest.slice(n);
      }
      line = rest;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  ensure(h: number) { if (this.y - h < M + 20) this.newPage(); }

  text(text: string, opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {}) {
    const size = opts.size ?? 10; const font = opts.font ?? this.font; const indent = opts.indent ?? 0;
    for (const line of this.wrap(text, font, size, W - indent)) {
      this.ensure(size * 1.4);
      this.page.drawText(line, { x: M + indent, y: this.y - size, size, font, color: opts.color ?? INK });
      this.y -= size * 1.4;
    }
    this.y -= opts.gap ?? 4;
  }
}

function drawTable(w: Writer, b: Extract<ReportBlock, { type: 'table' }>) {
  const size = 8.5;
  const n = b.columns.length;
  // Anchos proporcionales al contenido (con mínimo), ajustados al ancho útil.
  const natural = b.columns.map((c, i) => Math.max(40, ...[c, ...b.rows.map((r) => r[i] ?? '')].map((t) => Math.min(220, w.font.widthOfTextAtSize(w.clean(t, w.font), size) + 10))));
  const total = natural.reduce((a, x) => a + x, 0);
  const widths = natural.map((x) => (x / total) * W);
  const drawRow = (cells: string[], header: boolean, zebra: boolean) => {
    const font = header ? w.bold : w.font;
    const wrapped = cells.map((c, i) => w.wrap(c, font, size, widths[i]! - 8));
    const h = Math.max(...wrapped.map((l) => l.length)) * size * 1.3 + 6;
    w.ensure(h);
    if (zebra) w.page.drawRectangle({ x: M, y: w.y - h, width: W, height: h, color: ZEBRA });
    let x = M;
    wrapped.forEach((lines, i) => {
      lines.forEach((line, j) => {
        const right = !header && b.align?.[i] === 'right';
        const tw = font.widthOfTextAtSize(line, size);
        w.page.drawText(line, { x: right ? x + widths[i]! - 4 - tw : x + 4, y: w.y - 4 - size - j * size * 1.3, size, font, color: header ? INK : INK });
      });
      x += widths[i]!;
    });
    w.y -= h;
    if (header) w.page.drawLine({ start: { x: M, y: w.y }, end: { x: M + W, y: w.y }, thickness: 0.8, color: ORANGE });
  };
  drawRow(b.columns, true, false);
  b.rows.forEach((r, i) => drawRow(Array.from({ length: n }, (_, k) => r[k] ?? ''), false, i % 2 === 1));
  w.y -= 8;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v) ?? v;
}

const fmt = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: Math.abs(v) < 10 && !Number.isInteger(v) ? 1 : 0, useGrouping: 'always' } as Intl.NumberFormatOptions);

function drawBars(w: Writer, b: Extract<ReportBlock, { type: 'bars' }>) {
  const size = 8;
  const rowH = 14;
  const labelW = Math.min(170, Math.max(...b.items.map((i) => w.font.widthOfTextAtSize(w.clean(i.label, w.font), size))) + 8);
  const h = 18 + b.items.length * rowH + 6;
  w.ensure(h);
  w.page.drawText(w.clean(`${b.title} (${b.unit})`, w.bold), { x: M, y: w.y - 10, size: 9, font: w.bold, color: INK });
  w.y -= 18;
  const max = niceMax(Math.max(...b.items.map((i) => i.value), 0));
  const barW = W - labelW - 50;
  for (const it of b.items) {
    w.page.drawText(w.clean(it.label, w.font), { x: M, y: w.y - 10, size, font: w.font, color: INK });
    const bw = Math.max(0.5, (it.value / max) * barW);
    w.page.drawRectangle({ x: M + labelW, y: w.y - 11, width: bw, height: 9, color: ORANGE });
    w.page.drawText(fmt(it.value), { x: M + labelW + bw + 4, y: w.y - 10, size, font: w.font, color: MUTED });
    w.y -= rowH;
  }
  w.y -= 8;
}

function drawLine(w: Writer, b: Extract<ReportBlock, { type: 'line' }>) {
  const ch = 150; const size = 7.5;
  w.ensure(ch + 40);
  w.page.drawText(w.clean(`${b.title} (${b.unit})`, w.bold), { x: M, y: w.y - 10, size: 9, font: w.bold, color: INK });
  w.y -= 20;
  const vals = b.points.map((p) => p.value);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.05 || 1;
  const y0 = lo - pad; const y1 = hi + pad;
  const left = M + 50; const width = W - 60; const top = w.y; const bottom = w.y - ch;
  for (let k = 0; k <= 4; k++) {
    const v = y0 + ((y1 - y0) * k) / 4; const y = bottom + (ch * k) / 4;
    w.page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: 0.4, color: RULE });
    const t = fmt(v); w.page.drawText(t, { x: left - 6 - w.font.widthOfTextAtSize(t, size), y: y - 3, size, font: w.font, color: MUTED });
  }
  const xs = (i: number) => left + (b.points.length === 1 ? width / 2 : (width * i) / (b.points.length - 1));
  const ys = (v: number) => bottom + ((v - y0) / (y1 - y0)) * ch;
  for (let i = 1; i < b.points.length; i++) {
    w.page.drawLine({ start: { x: xs(i - 1), y: ys(b.points[i - 1]!.value) }, end: { x: xs(i), y: ys(b.points[i]!.value) }, thickness: 1.6, color: ORANGE });
  }
  const step = Math.ceil(b.points.length / 10);
  b.points.forEach((p, i) => {
    w.page.drawCircle({ x: xs(i), y: ys(p.value), size: 1.8, color: ORANGE });
    if (i % step === 0 || i === b.points.length - 1) {
      const t = w.clean(p.label, w.font); w.page.drawText(t, { x: xs(i) - w.font.widthOfTextAtSize(t, size) / 2, y: bottom - 12, size, font: w.font, color: MUTED });
    }
  });
  w.y = top - ch - 26;
}

const NATURE: Record<string, string> = { fact: 'Hecho', estimate: 'Estimación', hypothesis: 'Hipótesis' };

/** Genera el PDF. `sources` son las referencias del documento que EXISTEN en la BD, con etiqueta. */
export async function renderReportPdf(doc: ReportDoc, sources: ResolvedSource[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.title); pdf.setAuthor('CITYPULSE'); pdf.setCreator('CITYPULSE'); pdf.setProducer('CITYPULSE (pdf-lib)');
  pdf.setCreationDate(new Date(doc.generatedAt));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(pdf, font, bold, `CITYPULSE · ${doc.title}`);
  const index = new Map(sources.map((s, i) => [s.ref, i + 1]));
  const cite = (refs: string[]) => {
    const nums = [...new Set(refs.map((r) => index.get(r)).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
    return nums.length ? ` [${nums.join(', ')}]` : '';
  };

  // Portada / cabecera
  w.page.drawRectangle({ x: 0, y: A4[1] - 8, width: A4[0], height: 8, color: ORANGE });
  w.text('CITYPULSE', { size: 9, font: bold, color: ORANGE, gap: 2 });
  w.text(doc.title, { size: 18, font: bold, gap: 2 });
  w.text(doc.subtitle, { size: 10, color: MUTED, gap: 2 });
  w.text(`Generado: ${doc.generatedAt.slice(0, 16).replace('T', ' ')} UTC · Datos hasta: ${doc.dataAsOf.slice(0, 10)}`, { size: 8.5, color: MUTED, gap: 10 });

  for (const b of doc.blocks) {
    switch (b.type) {
      case 'heading':
        w.ensure(40); w.y -= 6;
        w.text(b.text, { size: 12, font: bold, gap: 2 });
        w.page.drawLine({ start: { x: M, y: w.y + 1 }, end: { x: M + 40, y: w.y + 1 }, thickness: 1.5, color: ORANGE });
        w.y -= 6;
        break;
      case 'paragraph': w.text(numberCitations(b.text, index), { size: b.muted ? 8.5 : 10, color: b.muted ? MUTED : INK }); break;
      case 'table': drawTable(w, b); break;
      case 'bars': if (b.items.length) drawBars(w, b); break;
      case 'line': if (b.points.length) drawLine(w, b); break;
      case 'claims':
        for (const c of b.items) w.text(`• ${NATURE[c.nature] ?? c.nature}: ${numberCitations(c.text, index)}${cite(c.refs)}`, { size: 9.5, indent: 6, gap: 2 });
        w.y -= 4;
        break;
    }
  }

  w.ensure(60); w.y -= 8;
  w.text('Fuentes y registros citados', { size: 12, font: bold, gap: 4 });
  if (!sources.length) w.text('Este informe no cita registros.', { size: 8.5, color: MUTED });
  sources.forEach((s, i) => w.text(`[${i + 1}] ${s.label} — ${s.ref}`, { size: 7.5, color: MUTED, gap: 1 }));
  w.y -= 8;
  w.text(doc.disclaimer, { size: 7.5, color: MUTED });

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, { x: A4[0] - M - 30, y: 24, size: 8, font, color: MUTED }));
  return pdf.save();
}
