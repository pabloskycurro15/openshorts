import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { ReportDoc } from '../../../packages/domain/src/index.ts';
import { numberCitations, renderReportPdf } from './pdf.ts';

const O1 = 'obs:11111111-1111-4111-8111-111111111111';
const O2 = 'obs:22222222-2222-4222-8222-222222222222';

// Documento de PRUEBA (cifras inventadas sólo para comprobar el maquetado).
export const sampleDoc: ReportDoc = {
  kind: 'territorial', title: 'Informe territorial: Municipio de prueba', subtitle: 'Indicadores, oferta registrada y oportunidades',
  generatedAt: '2026-12-21T10:00:00.000Z', dataAsOf: '2026-12-01T00:00:00Z',
  blocks: [
    { type: 'heading', text: 'Indicadores' },
    { type: 'table', columns: ['Indicador', 'Valor', 'Periodo', 'Naturaleza', 'Fuente'], align: ['left', 'right', 'left', 'left', 'left'],
      rows: Array.from({ length: 40 }, (_, i) => [`Indicador de prueba número ${i} con nombre largo`, `${(i * 1234).toLocaleString('es-ES')} hab.`, '2025', 'Hecho', 'INE — Padrón municipal']) },
    { type: 'line', title: 'Población', unit: 'hab.', points: Array.from({ length: 25 }, (_, i) => ({ label: String(2000 + i), value: 15000 + i * 300 + (i % 3) * 200 })) },
    { type: 'bars', title: 'Establecimientos registrados', unit: 'establecimientos', items: [{ label: 'Restauración', value: 220 }, { label: 'Salud', value: 31 }, { label: 'Educación', value: 0 }] },
    { type: 'paragraph', text: `Texto con cita [${O1}, ${O2}] y caracteres raros ≈ → ≥ 🙂 ñ á ü € “comillas”.` },
    { type: 'claims', items: [{ text: 'Afirmación de prueba', nature: 'fact', refs: [O1] }, { text: 'Hipótesis de prueba', nature: 'hypothesis', refs: [] }] },
    { type: 'paragraph', text: 'Nota', muted: true },
  ],
  refs: [O1, O2, 'obs:99999999-9999-4999-8999-999999999999'],
  disclaimer: 'Aviso de prueba.',
};

describe('PDF de informes', () => {
  it('numera las citas según la lista de fuentes y quita las no resueltas', () => {
    const idx = new Map([[O1, 1], [O2, 2]]);
    expect(numberCitations(`a [${O2}, ${O1}] b [obs:99999999-9999-4999-8999-999999999999]`, idx)).toBe('a [1, 2] b ');
  });

  it('genera un PDF válido de varias páginas con metadatos y sin romperse por caracteres no representables', async () => {
    const bytes = await renderReportPdf(sampleDoc, [{ ref: O1, label: 'Población · Prueba · 2025 (INE)' }, { ref: O2, label: 'Otra fuente' }]);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(pdf.getTitle()).toBe(sampleDoc.title);
    expect(pdf.getAuthor()).toBe('CITYPULSE');
  });
});
