import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { LedgerInput, type LedgerEntry, type LedgerSummary, type Principal } from '@jarvis/shared';
import type { Database } from '../storage/db';
import type { EventBus } from '../kernel/events';
import { defineTool, type ToolDefinition } from '../tools/registry';

type Row = { id: string; kind: 'income' | 'expense'; amount_cents: number; concept: string; category: string; date: string; project: string | null; recurring: 'monthly' | 'yearly' | null; source: string; created_at: string };
const toEntry = (r: Row): LedgerEntry => ({ id: r.id, kind: r.kind, amount: r.amount_cents / 100, concept: r.concept, category: r.category, date: r.date, project: r.project, recurring: r.recurring, source: r.source, createdAt: r.created_at });

/** Cuentas de la empresa: apunta lo que el usuario dice y hace sumas. No paga, no cobra y no se conecta a ningún banco. */
export class Ledger {
  constructor(private db: Database, private bus: EventBus, private today: () => string) {}

  add(who: Principal, input: LedgerInput, source = 'manual'): LedgerEntry {
    const i = LedgerInput.parse(input);
    const cents = Math.round(i.amount * 100);
    if (!cents) throw new Error('El importe debe ser mayor que cero');
    const id = randomUUID();
    this.db.prepare('INSERT INTO ledger (id, kind, amount_cents, concept, category, date, project, recurring, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, i.kind, cents, i.concept, i.category || (i.kind === 'income' ? 'ingresos' : 'otros'), i.date ?? this.today(), i.project ?? null, i.recurring ?? null, who.kind === 'user' ? source : `${who.kind}:${who.id}`, new Date().toISOString());
    this.bus.emit('brain.changed', { action: 'cuentas', id: null });
    return toEntry(this.db.prepare('SELECT * FROM ledger WHERE id = ?').get(id) as Row);
  }
  remove(who: Principal, id: string): boolean {
    if (who.kind !== 'user') throw new Error('Solo el usuario borra apuntes');
    const ok = this.db.prepare('DELETE FROM ledger WHERE id = ?').run(id).changes > 0;
    if (ok) this.bus.emit('brain.changed', { action: 'cuentas', id: null });
    return ok;
  }
  list(limit = 200): LedgerEntry[] { return (this.db.prepare('SELECT * FROM ledger ORDER BY date DESC, created_at DESC LIMIT ?').all(limit) as Row[]).map(toEntry); }
  setBudget(who: Principal, category: string, amount: number | null) {
    if (who.kind !== 'user') throw new Error('Solo el usuario pone presupuestos');
    if (amount === null) this.db.prepare('DELETE FROM ledger_budgets WHERE category = ?').run(category);
    else this.db.prepare('INSERT INTO ledger_budgets (category, limit_cents) VALUES (?, ?) ON CONFLICT(category) DO UPDATE SET limit_cents = excluded.limit_cents').run(category, Math.round(amount * 100));
  }

  summary(month = this.today().slice(0, 7)): LedgerSummary {
    const sum = (kind: string, prefix: string) => (this.db.prepare('SELECT COALESCE(SUM(amount_cents), 0) AS s FROM ledger WHERE kind = ? AND date LIKE ?').get(kind, `${prefix}%`) as { s: number }).s / 100;
    const [y, m] = month.split('-').map(Number) as [number, number];
    const months = Array.from({ length: 6 }, (_, k) => { const d = new Date(Date.UTC(y, m - 6 + k, 1)); return d.toISOString().slice(0, 7); });
    const budgets = new Map((this.db.prepare('SELECT category, limit_cents FROM ledger_budgets').all() as { category: string; limit_cents: number }[]).map((r) => [r.category, r.limit_cents / 100]));
    const cats = new Map((this.db.prepare("SELECT category, SUM(amount_cents) AS s FROM ledger WHERE kind = 'expense' AND date LIKE ? GROUP BY category").all(`${month}%`) as { category: string; s: number }[]).map((r) => [r.category, r.s / 100]));
    for (const c of budgets.keys()) if (!cats.has(c)) cats.set(c, 0);
    // Un gasto fijo se cuenta una vez por concepto (el último importe apuntado).
    const fixed = this.db.prepare("SELECT concept, recurring, amount_cents, MAX(date) FROM ledger WHERE kind = 'expense' AND recurring IS NOT NULL GROUP BY lower(concept)").all() as { recurring: string; amount_cents: number }[];
    const income = sum('income', month); const expense = sum('expense', month);
    return {
      month, income, expense, balance: Math.round((income - expense) * 100) / 100, yearIncome: sum('income', String(y)), yearExpense: sum('expense', String(y)),
      recurringMonthly: Math.round(fixed.reduce((n, r) => n + (r.recurring === 'yearly' ? r.amount_cents / 12 : r.amount_cents), 0)) / 100,
      byCategory: [...cats].map(([category, amount]) => ({ category, amount, budget: budgets.get(category) ?? null })).sort((a, b) => b.amount - a.amount),
      months: months.map((x) => ({ month: x, income: sum('income', x), expense: sum('expense', x) })), entries: (this.db.prepare('SELECT COUNT(*) AS n FROM ledger').get() as { n: number }).n,
    };
  }

  tools(): ToolDefinition[] {
    return [
      defineTool({
        name: 'finance.summary', description: 'Cuentas registradas de la empresa: ingresos, gastos, saldo del mes y del año, gastos fijos y presupuestos por categoría. Solo refleja lo que el usuario ha apuntado.',
        parameters: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).strict(), permissions: ['finance.read'], risk: 'low', sideEffects: false, risks: ['Envía importes de tu empresa al modelo de IA'], returns: 'Totales, categorías con presupuesto y evolución de seis meses.',
        execute: ({ month }) => this.summary(month),
      }),
      defineTool({
        name: 'finance.entries', description: 'Lista los últimos ingresos y gastos apuntados de la empresa.',
        parameters: z.object({ limit: z.number().int().min(1).max(100).default(30) }).strict(), permissions: ['finance.read'], risk: 'low', sideEffects: false, risks: ['Envía importes de tu empresa al modelo de IA'], returns: 'Apuntes con fecha, concepto, categoría e importe.',
        execute: ({ limit }) => this.list(limit),
      }),
      defineTool({
        name: 'finance.record', description: 'Apunta un ingreso o un gasto de la empresa que el usuario ha comunicado. No mueve dinero.',
        parameters: LedgerInput, permissions: ['finance.write'], risk: 'medium', sideEffects: true, risks: ['Cambia las cuentas apuntadas'], returns: 'El apunte creado.',
        execute: (i, ctx) => this.add(ctx.principal, i),
      }),
    ] as ToolDefinition[];
  }
}
