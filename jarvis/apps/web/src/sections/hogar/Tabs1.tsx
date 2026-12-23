import { useState } from 'react';
import { AlertTriangle, Archive, BookOpen, CalendarRange, History, ShoppingCart, Tags, Wrench } from 'lucide-react';
import type { HomeIncident, HomeMeal, HomeMenuEntry, HomeRecipe } from '@jarvis/shared';
import { Badge, Button, Empty, Panel } from '../../components/ui';
import { core, formatEur } from '../../lib/api';
import { timeAgo } from '../../lib/labels';
import { addDays, Adder, day, Form, Item, List, MEALS, qty, useHome, type FieldDef } from './common';
import { TaskItems } from './Tasks';

const SEVERITY: [string, string][] = [['normal', 'Normal'], ['high', 'Urgente'], ['low', 'Leve']];
const INC_STATUS: [string, string][] = [['open', 'Abierta'], ['in_progress', 'En reparación'], ['resolved', 'Resuelta']];

export function Incidents() {
  const { d, act } = useHome();
  const [edit, setEdit] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const fields: FieldDef[] = [
    { key: 'title', label: 'Qué ha pasado', required: true, wide: true }, { key: 'room', label: 'Habitación', nullable: true }, { key: 'asset', label: 'Aparato', nullable: true },
    { key: 'severity', label: 'Gravedad', type: 'select', options: SEVERITY }, { key: 'description', label: 'Detalles', type: 'area', wide: true },
  ];
  const more: FieldDef[] = [...fields, { key: 'status', label: 'Estado', type: 'select', options: INC_STATUS }, { key: 'cost', label: 'Coste (€)', type: 'number', nullable: true }, { key: 'notes', label: 'Notas', type: 'area', wide: true }];
  const list = d.incidents.filter((i) => all || i.status !== 'resolved');
  const tone = (i: HomeIncident) => (i.status === 'resolved' ? 'ok' : i.severity === 'high' ? 'danger' : 'warn');
  return (
    <Panel title="Averías e incidencias" icon={AlertTriangle} actions={d.incidents.some((i) => i.status === 'resolved') && <Button tone="ghost" onClick={() => setAll((x) => !x)}>{all ? 'Solo abiertas' : 'Ver resueltas'}</Button>}>
      <Adder label="Registrar avería">{(close) => <Form id="inc" fields={fields} initial={{ severity: 'normal' }} submit="Registrar" onCancel={close} onSubmit={async (v) => { const ok = await act('incidents.save', v, 'Incidencia registrada.'); if (ok) close(); return ok; }} />}</Adder>
      {list.length ? <List>{list.map((i) => (
        <Item key={i.id} title={i.title} tags={<><Badge tone={tone(i)}>{INC_STATUS.find(([k]) => k === i.status)![1]}</Badge>{i.severity === 'high' && i.status !== 'resolved' && <Badge tone="danger">Urgente</Badge>}</>}
          meta={[i.asset, i.room, timeAgo(i.createdAt), i.costCents !== null && formatEur(i.costCents)].filter(Boolean).join(' · ')} onEdit={() => setEdit(edit === i.id ? null : i.id)}
          actions={i.status !== 'resolved' && <Button onClick={() => void act('incidents.save', { id: i.id, status: 'resolved' }, 'Marcada como resuelta.')}>Resuelta</Button>}>
          {(i.description || i.notes) && <p className="mt-1 text-xs whitespace-pre-wrap text-muted">{[i.description, i.notes].filter(Boolean).join('\n')}</p>}
          {edit === i.id && <div className="mt-3"><Form id={`inc-${i.id}`} fields={more} initial={{ ...i, cost: i.costCents === null ? null : i.costCents / 100 }} submit="Guardar" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('incidents.save', { id: i.id, ...v }); if (ok) setEdit(null); return ok; }} /></div>}
        </Item>
      ))}</List> : <Empty>Ninguna avería abierta.</Empty>}
    </Panel>
  );
}

export function HouseTab() {
  const { d, act } = useHome();
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <TaskItems tasks={d.tasks} today={d.today} division="home" members={d.members} act={act} />
      <div className="space-y-4">
        <Incidents />
        <Panel title="Actividad del hogar" icon={History}>
          {d.activity.length ? <ul className="space-y-1.5 text-sm">{d.activity.slice(0, 12).map((a, i) => <li key={i} className="flex gap-2"><span className="w-28 shrink-0 text-xs leading-5 text-dim">{timeAgo(a.ts)}</span><span className="min-w-0 flex-1 text-muted"><span className="text-ink">{a.by}</span> · {ACTION[a.action] ?? a.action}{a.detail && `: ${a.detail}`}</span></li>)}</ul> : <Empty>Aún no hay actividad.</Empty>}
        </Panel>
      </div>
    </div>
  );
}
const ACTION: Record<string, string> = {
  'incidents.save': 'incidencia', 'maintenance.save': 'mantenimiento', 'maintenance.done': 'mantenimiento hecho', 'maintenance.delete': 'mantenimiento borrado', 'pantry.set': 'despensa', 'pantry.delete': 'despensa, producto quitado',
  'shopping.add': 'añadido a la compra', 'shopping.update': 'compra', 'shopping.from_menu': 'compra desde el menú', 'prices.record': 'precio', 'menu.recipe': 'receta', 'menu.set': 'menú', 'menu.clear': 'menú, plato quitado', 'members.save': 'ficha de una persona', 'members.delete': 'ficha borrada',
  'events.save': 'agenda', 'events.delete': 'evento borrado', 'expenses.save': 'gasto', 'expenses.delete': 'gasto borrado', 'expenses.budget': 'presupuesto',
};

export function MaintenanceTab() {
  const { d, act } = useHome();
  const [edit, setEdit] = useState<string | null>(null);
  const KIND: [string, string][] = [['cleaning', 'Limpieza'], ['review', 'Revisión'], ['repair', 'Reparación']];
  const fields: FieldDef[] = [
    { key: 'title', label: 'Qué toca', required: true, wide: true }, { key: 'kind', label: 'Tipo', type: 'select', options: KIND }, { key: 'nextDue', label: 'Próxima fecha', type: 'date', nullable: true }, { key: 'everyDays', label: 'Repetir cada (días)', type: 'number', nullable: true },
    { key: 'asset', label: 'Aparato', nullable: true, placeholder: 'Caldera' }, { key: 'room', label: 'Habitación', nullable: true }, { key: 'notes', label: 'Notas', type: 'area', wide: true },
  ];
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <Panel title="Calendario de mantenimiento" icon={Wrench}>
        <Adder label="Nuevo mantenimiento">{(close) => <Form id="mt" fields={fields} initial={{ kind: 'cleaning', nextDue: d.today }} onCancel={close} onSubmit={async (v) => { const ok = await act('maintenance.save', v, 'Mantenimiento guardado.'); if (ok) close(); return ok; }} />}</Adder>
        {d.maintenance.length ? <List>{d.maintenance.map((m) => (
          <Item key={m.id} title={m.title} tags={<><Badge>{KIND.find(([k]) => k === m.kind)![1]}</Badge>{m.nextDue && m.nextDue < d.today && <Badge tone="danger">Atrasado</Badge>}</>}
            meta={[m.nextDue ? `Toca el ${day(m.nextDue)}` : 'Sin fecha', m.everyDays && `cada ${m.everyDays} días`, m.asset, m.room, m.lastDone && `última vez: ${day(m.lastDone)}`].filter(Boolean).join(' · ')}
            onEdit={() => setEdit(edit === m.id ? null : m.id)} onDelete={() => void act('maintenance.delete', { id: m.id }, 'Borrado.', `¿Borrar «${m.title}»?`)}
            actions={<Button onClick={() => void act('maintenance.done', { id: m.id }, 'Hecho. Próxima fecha calculada.')}>Hecho</Button>}>
            {m.notes && <p className="mt-1 text-xs whitespace-pre-wrap text-muted">{m.notes}</p>}
            {edit === m.id && <div className="mt-3"><Form id={`mt-${m.id}`} fields={fields} initial={{ ...m }} submit="Guardar" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('maintenance.save', { id: m.id, ...v }); if (ok) setEdit(null); return ok; }} /></div>}
          </Item>
        ))}</List> : <Empty>Añade limpiezas, revisiones de aparatos o reparaciones y JARVIS te avisará cuando toquen.</Empty>}
      </Panel>
      <Incidents />
    </div>
  );
}

export function ShoppingTab() {
  const { d, act } = useHome();
  const [buying, setBuying] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const pending = d.shopping.filter((s) => s.status === 'pending');
  const bought = d.shopping.filter((s) => s.status === 'bought');
  const byCategory = [...new Set(pending.map((s) => s.category))];
  const low = new Set(d.overview.pantry.low);
  const expiring = new Set(d.overview.pantry.expiring.map((e) => e.name));
  const product: FieldDef[] = [
    { key: 'name', label: 'Producto', required: true }, { key: 'category', label: 'Categoría', placeholder: 'Fruta, lácteos…' }, { key: 'quantity', label: 'Cantidad', type: 'number' }, { key: 'unit', label: 'Unidad', type: 'select', options: UNITS },
  ];
  const pantry: FieldDef[] = [...product, { key: 'minQuantity', label: 'Avisar por debajo de', type: 'number', nullable: true }, { key: 'expiresOn', label: 'Caduca el', type: 'date', nullable: true }];
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Panel title={`Lista de la compra · ${pending.length}`} icon={ShoppingCart} actions={<Button onClick={() => void act('shopping.from_menu', {}, 'Lista completada con lo que falta para el menú de 7 días.')}>Completar con el menú</Button>}>
          <Adder label="Añadir producto">{(close) => <Form id="shop" fields={[...product, { key: 'store', label: 'Tienda' }]} initial={{ unit: 'ud' }} onCancel={close} onSubmit={(v) => act('shopping.add', { items: [v] }, 'Añadido a la lista.')} />}</Adder>
          {pending.length ? byCategory.map((c) => (
            <div key={c} className="mb-3"><h3 className="mb-1.5 text-xs text-muted">{c}</h3>
              <List>{pending.filter((s) => s.category === c).map((s) => (
                <Item key={s.id} title={s.name} meta={[qty(s.quantity, s.unit), s.store, s.addedBy !== 'usuario' && `lo pidió ${s.addedBy}`].filter(Boolean).join(' · ')} actions={<Button onClick={() => setBuying(buying === s.id ? null : s.id)}>Comprado</Button>}
                  onDelete={() => void act('shopping.update', { id: s.id, status: 'removed' }, 'Quitado de la lista.')}>
                  {buying === s.id && <div className="mt-3"><Form id={`buy-${s.id}`} fields={[{ key: 'price', label: 'Precio pagado (€), opcional', type: 'number' }, { key: 'store', label: 'Tienda' }]} initial={{ store: s.store }} submit="Pasar a la despensa" onCancel={() => setBuying(null)} onSubmit={async (v) => { const ok = await act('shopping.update', { id: s.id, status: 'bought', ...v }, 'Comprado: ya está en la despensa.'); if (ok) setBuying(null); return ok; }} /></div>}
                </Item>
              ))}</List>
            </div>
          )) : <Empty>La lista está vacía. JARVIS no compra nada por su cuenta: aquí solo se apunta.</Empty>}
        </Panel>
        <Prices />
      </div>
      <div className="space-y-4">
        <Panel title={`Despensa · ${d.pantry.length}`} icon={Archive}>
          <Adder label="Añadir a la despensa">{(close) => <Form id="pan" fields={pantry} initial={{ unit: 'ud' }} onCancel={close} onSubmit={(v) => act('pantry.set', v, 'Guardado en la despensa.')} />}</Adder>
          {d.pantry.length ? <List>{d.pantry.map((p) => (
            <Item key={p.id} title={p.name} tags={<>{low.has(p.name) && <Badge tone="warn">Queda poco</Badge>}{expiring.has(p.name) && <Badge tone="danger">Caduca pronto</Badge>}</>}
              meta={[qty(p.quantity, p.unit), p.category, p.expiresOn && `caduca ${day(p.expiresOn)}`].filter(Boolean).join(' · ')} onEdit={() => setEdit(edit === p.id ? null : p.id)} onDelete={() => void act('pantry.delete', { id: p.id }, 'Quitado de la despensa.', `¿Quitar «${p.name}» del inventario?`)}>
              {edit === p.id && <div className="mt-3"><Form id={`pan-${p.id}`} fields={pantry.slice(1)} initial={{ ...p }} submit="Guardar" onCancel={() => setEdit(null)} onSubmit={async (v) => { const ok = await act('pantry.set', { name: p.name, ...v }); if (ok) setEdit(null); return ok; }} /></div>}
            </Item>
          ))}</List> : <Empty>Apunta lo que tienes en casa: así el menú y la compra parten de datos reales.</Empty>}
        </Panel>
        {bought.length > 0 && <Panel title="Historial de compras" icon={History}><ul className="space-y-1.5 text-sm">{bought.slice(0, 15).map((s) => <li key={s.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{s.name} <span className="text-xs text-muted">{qty(s.quantity, s.unit)}{s.store && ` · ${s.store}`}</span></span><span className="shrink-0 text-muted">{s.priceCents !== null ? formatEur(s.priceCents) : 'sin precio'}</span></li>)}</ul></Panel>}
      </div>
    </div>
  );
}
const UNITS: [string, string][] = ['ud', 'g', 'kg', 'ml', 'l'].map((u) => [u, u]);

function Prices() {
  const { d, act } = useHome();
  const products = [...new Set(d.prices.map((p) => p.product))];
  return (
    <Panel title="Precios y ofertas" icon={Tags}>
      <p className="mb-3 text-xs text-muted">Solo precios que hayas visto tú o pagado: JARVIS no los inventa ni los saca de las webs de los supermercados.</p>
      <Adder label="Apuntar precio">{(close) => <Form id="price" fields={[{ key: 'product', label: 'Producto', required: true }, { key: 'store', label: 'Tienda', required: true }, { key: 'price', label: 'Precio (€)', type: 'number', required: true }, { key: 'quantity', label: 'Por cantidad', type: 'number' }, { key: 'unit', label: 'Unidad', type: 'select', options: UNITS }, { key: 'offer', label: 'Es una oferta', type: 'check' }]} initial={{ quantity: 1, unit: 'ud' }} submit="Guardar" onCancel={close} onSubmit={(v) => act('prices.record', v, 'Precio guardado.')} />}</Adder>
      {products.length ? <List>{products.map((name) => {
        const last = [...new Map(d.prices.filter((p) => p.product === name).sort((a, b) => a.seenOn.localeCompare(b.seenOn)).map((p) => [p.store, p])).values()];
        return <Item key={name} title={name} meta={last.map((p) => `${p.store}: ${formatEur(p.priceCents)} / ${qty(p.quantity, p.unit)}${p.offer ? ' (oferta)' : ''} · ${day(p.seenOn)}`).join('  —  ')} />;
      })}</List> : <Empty>Aún no hay precios. Se guardan también al marcar un producto como comprado.</Empty>}
    </Panel>
  );
}

const lines = (s: unknown) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
/** «200 g arroz» → { quantity: 200, unit: 'g', name: 'arroz' } */
export function parseIngredient(line: string) {
  const m = /^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|ud|uds|unidades|cucharadas?|cucharaditas?|dientes?|pizcas?)?\.?\s+(?:de\s+)?(.+)$/i.exec(line.trim());
  if (!m) return { name: line.trim(), quantity: 1, unit: 'ud' };
  const u = (m[2] ?? 'ud').toLowerCase();
  return { name: m[3]!.trim(), quantity: Number(m[1]!.replace(',', '.')), unit: /^u/.test(u) ? 'ud' : u };
}

function RecipeCard({ r }: { r: HomeRecipe }) {
  const { act, d } = useHome();
  const [edit, setEdit] = useState(false);
  const [n, setN] = useState(d.settings.servings);
  if (edit) return <li className="rounded-xl border border-navy-700 bg-navy-900/50 p-3"><RecipeForm r={r} close={() => setEdit(false)} /></li>;
  return (
    <Item title={r.title} tags={r.allergens?.map((a) => <Badge key={a} tone="warn">{a}</Badge>)} meta={[`${r.servings} personas`, r.minutes && `${r.minutes} min`, r.tags.join(', '), r.allergens === null && 'alérgenos sin declarar'].filter(Boolean).join(' · ')}
      onEdit={() => setEdit(true)} onDelete={() => void act('recipes.delete', { id: r.id }, 'Receta borrada.', `¿Borrar la receta «${r.title}»?`)}>
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-accent-soft">Ingredientes y pasos</summary>
        <label className="mt-2 flex items-center gap-2 text-xs text-muted">Para <input type="number" min={1} max={50} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} className="w-16 rounded-lg border border-navy-600 bg-navy-900 px-2 py-1 text-ink" /> personas</label>
        <ul className="mt-2 list-disc pl-5 text-muted">{r.ingredients.map((i, k) => <li key={k}>{qty((i.quantity * n) / r.servings, i.unit)} {i.name}</li>)}</ul>
        <ol className="mt-2 list-decimal space-y-1 pl-5">{r.steps.map((x, k) => <li key={k}>{x}</li>)}</ol>
      </details>
    </Item>
  );
}
function RecipeForm({ r, close }: { r?: HomeRecipe; close: () => void }) {
  const { act } = useHome();
  return <Form id={`rec-${r?.id ?? 'new'}`} submit="Guardar receta" onCancel={close} initial={r ? { ...r, ingredients: r.ingredients.map((i) => `${i.quantity} ${i.unit} ${i.name}`).join('\n'), steps: r.steps.join('\n'), noAllergens: r.allergens?.length === 0 } : { servings: 2 }}
    fields={[{ key: 'title', label: 'Receta', required: true }, { key: 'tags', label: 'Etiquetas (comida, cena, rápida…)', type: 'list' }, { key: 'servings', label: 'Personas', type: 'number', required: true }, { key: 'minutes', label: 'Minutos', type: 'number', nullable: true },
      { key: 'ingredients', label: 'Ingredientes, uno por línea', type: 'area', wide: true, required: true, placeholder: '200 g arroz\n2 ud huevos' }, { key: 'steps', label: 'Pasos, uno por línea', type: 'area', wide: true, required: true }, { key: 'allergens', label: 'Alérgenos que lleva', type: 'list', placeholder: 'huevo, gluten' }, { key: 'noAllergens', label: 'Comprobado: no lleva alérgenos', type: 'check' }]}
    onSubmit={async ({ noAllergens, allergens, ingredients, steps, ...v }) => {
      const a = allergens as string[];
      const ok = await act('recipes.save', { ...(r ? { id: r.id } : {}), ...v, ingredients: lines(ingredients).map(parseIngredient), steps: lines(steps), allergens: a.length ? a : noAllergens ? [] : null }, 'Receta guardada.');
      if (ok) close();
      return ok;
    }} />;
}

type Suggested = HomeMenuEntry & { reasons: string[]; unverified: boolean };

export function KitchenTab() {
  const { d, act, refresh } = useHome();
  const [from, setFrom] = useState(d.today);
  const [cell, setCell] = useState<{ date: string; meal: string } | null>(null);
  const [proposal, setProposal] = useState<{ menu: Suggested[]; notes: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const at = (date: string, meal: string) => d.menu.find((m) => m.date === date && m.meal === meal);
  const suggest = async () => {
    setErr(null);
    try { const r = await core.run<{ menu: Suggested[]; gaps: unknown[] }>('menu.suggest', { from, days: 7 }); setProposal({ menu: r.menu, notes: [...(r.gaps.length ? [`${r.gaps.length} comidas quedan vacías: faltan recetas compatibles para no repetir.`] : []), ...(r.menu.some((m) => m.unverified) ? ['Hay platos con alérgenos sin declarar: compruébalos antes de guardar.'] : [])] }); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <Panel title="Menú semanal" icon={CalendarRange} actions={<div className="flex flex-wrap justify-end gap-1"><Button tone="ghost" onClick={() => setFrom(addDays(from, -7))} title="Semana anterior">←</Button><Button tone="ghost" onClick={() => setFrom(d.today)}>Hoy</Button><Button tone="ghost" onClick={() => setFrom(addDays(from, 7))} title="Semana siguiente">→</Button><Button tone="accent" disabled={!d.recipes.length} onClick={() => void suggest()} title={d.recipes.length ? undefined : 'Guarda antes alguna receta'}>Proponer menú</Button></div>}>
        {err && <p role="alert" className="mb-3 text-sm text-danger">{err}</p>}
        {proposal && (
          <div className="mb-4 rounded-xl border border-accent/50 bg-accent/8 p-3">
            <h3 className="text-sm text-ink">Propuesta (sin guardar)</h3>
            {proposal.menu.length ? <ul className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">{proposal.menu.map((m) => <li key={`${m.date}${m.meal}`}><span className="text-muted">{day(m.date)}, {MEALS.find(([k]) => k === m.meal)![1].toLowerCase()}:</span> {m.title}{m.reasons.length > 0 && <span className="block text-xs text-dim">{m.reasons.join(' · ')}</span>}</li>)}</ul> : <p className="mt-1 text-sm text-muted">No hay recetas compatibles para proponer.</p>}
            {proposal.notes.map((n) => <p key={n} className="mt-1 text-xs text-warn">{n}</p>)}
            <div className="mt-3 flex gap-2">{proposal.menu.length > 0 && <Button tone="accent" onClick={async () => { if (await act('menu.set', { entries: proposal.menu.map(({ date, meal, recipeId, title, servings }) => ({ date, meal, recipeId, title, servings })) }, 'Menú guardado.')) setProposal(null); }}>Guardar este menú</Button>}<Button tone="ghost" onClick={() => setProposal(null)}>Descartar</Button></div>
          </div>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {days.map((dt) => (
            <div key={dt} className={`rounded-xl border p-2.5 ${dt === d.today ? 'border-accent/70' : 'border-navy-700'} bg-navy-900/50`}>
              <h3 className="mb-1.5 text-xs text-ink">{day(dt)}</h3>
              {MEALS.map(([meal, label]) => { const e = at(dt, meal); return (
                <button key={meal} type="button" onClick={() => setCell({ date: dt, meal })} aria-label={`${label} del ${day(dt)}: ${e?.title ?? 'vacío'}`} className="block w-full rounded-lg px-1.5 py-1 text-left hover:bg-navy-800">
                  <span className="block text-[11px] text-dim">{label}</span><span className={`block text-[13px] ${e ? 'text-ink' : 'text-dim'}`}>{e?.title ?? '+'}</span>
                </button>
              ); })}
            </div>
          ))}
        </div>
        {cell && (
          <div className="mt-3 rounded-xl border border-navy-700 bg-navy-900/40 p-3">
            <h3 className="mb-2 text-sm text-ink">{MEALS.find(([k]) => k === cell.meal)![1]} · {day(cell.date)}</h3>
            <Form key={`${cell.date}${cell.meal}`} id="cell" submit="Guardar plato" onCancel={() => setCell(null)} initial={{ recipeId: at(cell.date, cell.meal)?.recipeId ?? '', title: at(cell.date, cell.meal)?.recipeId ? '' : at(cell.date, cell.meal)?.title, servings: at(cell.date, cell.meal)?.servings ?? d.settings.servings }}
              fields={[{ key: 'recipeId', label: 'Receta guardada', type: 'select', nullable: true, options: [['', 'Otro plato'], ...d.recipes.map((r) => [r.id, r.title] as [string, string])] }, { key: 'title', label: 'Otro plato' }, { key: 'servings', label: 'Personas', type: 'number' }]}
              onSubmit={async (v) => { const title = d.recipes.find((r) => r.id === v.recipeId)?.title ?? v.title; const ok = await act('menu.set', { entries: [{ date: cell.date, meal: cell.meal as HomeMeal, recipeId: v.recipeId, title: title ?? '', servings: v.servings }] }, 'Plato guardado.'); if (ok) setCell(null); return ok; }} />
            {at(cell.date, cell.meal) && <div className="mt-2"><Button tone="danger" onClick={async () => { if (await act('menu.clear', cell, 'Plato quitado.')) setCell(null); }}>Quitar plato</Button></div>}
          </div>
        )}
      </Panel>
      <Panel title={`Recetas · ${d.recipes.length}`} icon={BookOpen} actions={<Button tone="ghost" onClick={() => void refresh()}>Actualizar</Button>}>
        <Adder label="Nueva receta">{(close) => <RecipeForm close={close} />}</Adder>
        {d.recipes.length ? <List>{d.recipes.map((r) => <RecipeCard key={r.id} r={r} />)}</List> : <Empty>Guarda tus recetas o pídeselas a Kitchen: el menú semanal se propone con ellas.</Empty>}
      </Panel>
    </div>
  );
}
