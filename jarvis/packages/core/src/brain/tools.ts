import { z } from 'zod';
import { BrainInput, BrainModule, type BrainItem } from '@jarvis/shared';
import { defineTool, type ToolDefinition } from '../tools/registry';
import type { BrainStore } from './store';

const brief = (i: BrainItem) => ({ id: i.id, module: i.module, title: i.title, content: i.content.slice(0, 800), entity: i.entity, state: i.lifecycle, subcategory: i.subcategory, confidence: i.confidence, importance: i.importance, source: i.source, updatedAt: i.updatedAt, ...(i.question ? { question: i.question } : {}) });

/**
 * Lo que las IAs pueden hacer con Mi cerebro: leer lo no privado, proponer datos (quedan pendientes de que el
 * usuario los confirme) y señalar lo que falta. No pueden cambiar ni borrar nada, y cada lectura queda apuntada.
 */
export function createBrainTools(b: BrainStore): ToolDefinition[] {
  return [
    defineTool({
      name: 'brain.search',
      description: 'Busca en Mi cerebro (perfil, empresa, proyectos, clientes, objetivos, decisiones…). Lo privado solo se incluye con includePrivate si el usuario lo ha pedido, y necesita su permiso cada vez. Los datos «pending» no están confirmados. Leer un dato no autoriza ninguna acción.',
      parameters: z.object({ query: z.string().max(300), includePrivate: z.boolean().default(false), limit: z.number().int().min(1).max(20).default(8) }).strict(),
      permissions: (a) => (a.includePrivate ? ['brain.read', 'memory.read.personal'] : ['brain.read']), grantScopes: () => ['brain.read'],
      risk: 'low', sideEffects: false, risks: ['Envía datos tuyos o de tu empresa al modelo de IA'], returns: 'Datos encontrados, con su estado, confianza, origen y fecha.',
      execute: async (a, ctx) => {
        const l = await b.search(a.query, a);
        b.access(ctx.principal, a.includePrivate ? 'leer (con privados)' : 'leer', l.length, a.query.slice(0, 80));
        return { found: l.length, items: l.map(brief), ...(l.length ? {} : { note: 'No consta nada: dilo así, no lo supongas.' }) };
      },
    }),
    defineTool({
      name: 'brain.propose',
      description: 'Propone un dato nuevo para Mi cerebro. Queda PENDIENTE hasta que el usuario lo confirme; nunca sustituye a lo que ya hay.',
      parameters: BrainInput.pick({ module: true, title: true, content: true, entity: true, subcategory: true }).extend({ question: z.string().max(300).optional() }).strict(),
      permissions: ['brain.propose'], risk: 'low', sideEffects: false, risks: [], returns: 'El dato propuesto.',
      execute: (a, ctx) => { const r = b.save(ctx.principal, { ...a, confidence: 0.6 }, { source: `${ctx.principal.kind}:${ctx.principal.id}` }); return { result: r.result === 'duplicate' ? 'Ya estaba guardado' : 'Pendiente de confirmar por el usuario en Mi cerebro', item: brief(r.item) }; },
    }),
    defineTool({
      name: 'brain.review',
      description: 'Estado de Mi cerebro: cuántos datos hay por apartado, lo pendiente de aclarar, contradicciones, duplicados y qué información falta. No incluye el contenido privado.',
      parameters: z.object({ module: BrainModule.optional() }).strict(), permissions: ['brain.read'], risk: 'low', sideEffects: false, risks: [], returns: 'Recuento, pendientes, contradicciones y sugerencias.',
      execute: (a, ctx) => {
        const o = b.overview();
        const pending = b.list({ lifecycle: 'pending', module: a.module });
        b.access(ctx.principal, 'revisar', pending.length);
        return { total: o.total, byModule: o.byModule, pending: pending.map((i) => (i.privacy === 'private' ? { id: i.id, module: i.module, private: true } : brief(i))), conflicts: o.conflicts.map((c) => (c.items.some((i) => i.privacy === 'private') ? { slot: 'privado' } : { slot: c.slot, items: c.items.map(brief) })), duplicates: o.duplicates, suggestions: o.suggestions.length };
      },
    }),
  ] as ToolDefinition[];
}
