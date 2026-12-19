import type { ModuleDef } from '../modules/registry'

/**
 * Página explícita de módulo no implementado. Deliberadamente NO muestra
 * gráficos ni cifras de ejemplo: nada debe aparentar funcionar sin estarlo.
 */
export function ModulePending({ module }: { module: ModuleDef }) {
  return (
    <section className="mx-auto max-w-3xl p-6 md:p-10">
      <p className="text-xs uppercase tracking-[0.2em] text-pulse-400">Fase {module.phase}</p>
      <h1 className="mt-2 text-2xl font-semibold md:text-3xl">{module.label}</h1>
      <p className="mt-3 text-ink-300">{module.summary}</p>
      <div role="status" className="mt-8 rounded-2xl border border-ink-700 bg-ink-900 p-5">
        <p className="font-medium">Módulo pendiente de implementación</p>
        <p className="mt-1 text-sm text-ink-300">
          Se construirá en la fase {module.phase}. No se muestran datos de ejemplo para no confundir
          información real con relleno.
        </p>
      </div>
    </section>
  )
}
