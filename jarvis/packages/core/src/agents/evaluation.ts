import type { EvaluationCheck, TaskEvaluation, TaskView } from '@jarvis/shared';
import { agentDef } from './definitions';

const MISSING = /\b(me falta|falta(?:n)? (?:el|la|los|las|un|una|dato|informaci)|no dispongo de|no tengo acceso|sin acceso a|necesitar[ií]a saber|no consta|no he podido)\b/i;

/**
 * Autoevaluación al terminar una tarea. Se calcula con lo que pasó de verdad (registro de cada agente,
 * revisión del supervisor, gasto), sin otra llamada a la IA. null = no se puede saber, y se dice.
 */
export function evaluateTask(t: TaskView, o: { limitUsd: number }): TaskEvaluation {
  const subs = t.subtasks;
  const done = subs.filter((s) => s.status === 'done');
  const failed = subs.filter((s) => s.status === 'failed');
  const logs = subs.flatMap((s) => s.log);
  const denied = logs.filter((l) => /denegad|sin permiso/i.test(l.text)).length;
  const tools = new Set(logs.filter((l) => l.kind === 'tool').map((l) => l.text.split(':')[0]));
  const missing = done.filter((s) => MISSING.test(s.result ?? ''));
  const review = t.review ?? '';
  const objected = /^(Con reparos|Pidió corregir)/.test(review);
  const names = (l: typeof subs) => [...new Set(l.map((s) => agentDef(s.agentId)?.name ?? s.agentId))].join(', ');
  const checks: EvaluationCheck[] = [
    { id: 'understood', label: 'Entendió la petición', ok: subs.length > 0, detail: subs.length ? `La dividió en ${subs.length} paso(s)` : 'No llegó a preparar un plan' },
    { id: 'agents', label: 'Agentes adecuados', ok: subs.length ? !failed.length : null, detail: failed.length ? `No pudieron: ${names(failed)}` : names(done) || 'Sin agentes' },
    { id: 'missing', label: 'Sin información que falte', ok: done.length ? !missing.length : null, detail: missing.length ? `Avisan de que falta algo: ${names(missing)}` : 'Ningún agente avisa de que falte nada' },
    { id: 'contradictions', label: 'Sin contradicciones', ok: !review || review.startsWith('No se pudo') ? null : !objected, detail: review || 'No hubo revisión del supervisor (solo revisa a partir de 3 pasos)' },
    { id: 'goals', label: 'Objetivo cumplido', ok: subs.length ? t.status === 'done' && done.length === subs.length : false, detail: `${done.length} de ${subs.length} pasos terminados` },
    { id: 'verifiable', label: 'Resultados comprobables', ok: tools.size > 0 ? true : null, detail: tools.size ? `Usó ${tools.size} herramienta(s): ${[...tools].slice(0, 6).join(', ')}` : 'Sin herramientas: es redacción o razonamiento, compruébalo tú' },
    { id: 'budget', label: 'Dentro del presupuesto', ok: t.costUsd <= o.limitUsd, detail: `${t.costUsd.toFixed(3)} $ de ${o.limitUsd.toFixed(2)} $` },
    { id: 'permissions', label: 'Permisos respetados', ok: true, detail: denied ? `${denied} acción(es) no autorizadas, que no se hicieron` : 'Nada fuera de sus permisos' },
  ];
  const known = checks.filter((c) => c.ok !== null);
  return { score: Math.round((known.filter((c) => c.ok).length / known.length) * 100), checks, at: new Date().toISOString() };
}
