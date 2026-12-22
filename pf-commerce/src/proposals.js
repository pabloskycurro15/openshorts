// Propuesta comercial personalizada a partir de HECHOS de la ficha. Lo que no se sabe, no se afirma.
import { SERVICES, estimateBudget } from './catalog.js'

export function buildProposal({ business: b, scoring }, { pricing, agencyName = 'PF Digital' } = {}) {
  const s = SERVICES[scoring.service.id]
  const facts = scoring.components.flatMap((c) => c.reasons).filter((r) => r.nature === 'hecho' && !/FICTICIO|dato\(s\) confirmados|Investigado hace|Identidad/.test(r.text))
  const estimates = scoring.service.reasons.filter((r) => r.nature !== 'hecho')
  const hook = facts.find((f) => /Evidencia verificada/.test(f.text))?.text.replace(/^Evidencia verificada: /, '')
  const budget = estimateBudget(pricing, scoring.service.id)
  const where = b.municipality ? ` en ${b.municipality}` : ''
  const warnings = []
  if (b.example) warnings.push('NEGOCIO FICTICIO de demostración: no usar con clientes reales')
  if (!['email', 'phone'].some((k) => b.contacts[k].status === 'confirmado')) warnings.push('No hay correo ni teléfono confirmados: conseguir un contacto comercial antes')
  warnings.push('Comunicaciones comerciales: solo con permiso o base legal (LSSI art. 21 para correo); comprobar la Lista Robinson antes de llamar a números que no sean claramente comerciales')

  const summary = `Proponer a ${b.name}${where} ${s.pitch}.`
  const diagnosis = [
    ...facts.map((f) => `Hecho: ${f.text}`),
    ...estimates.map((e) => `${e.nature === 'hipótesis' ? 'Hipótesis' : 'Estimación'}: ${e.text}`),
  ]
  const proposalText = [
    `Propuesta para ${b.name}`,
    '',
    hook ? `Hemos visto que ${hook}.` : `Hemos revisado la información pública de ${b.name}.`,
    `Desde ${agencyName} os proponemos ${s.pitch}.`,
    '',
    'Qué ganaríais:',
    ...s.benefits.map((x) => `- ${x}`),
    '',
    budget.configured ? budget.text : 'Presupuesto: a concretar tras una primera conversación.',
    'Sin compromiso: os lo explicamos en una llamada breve y decidís después.',
  ].join('\n')
  const callScript = [
    `Apertura: «Hola, ¿hablo con ${b.name}? Soy [tu nombre], de ${agencyName}. ¿Tenéis un par de minutos? Si no es buen momento, os llamo cuando digáis.»`,
    `Motivo: «Ayudamos a negocios${where} con ${s.name.toLowerCase()}.${hook ? ` Al ver vuestra información pública nos fijamos en que ${hook}.` : ''}»`,
    'Pregunta abierta: «¿Cómo os llegan ahora los clientes nuevos y cómo gestionáis las citas o consultas?»',
    'Escuchar y anotar. No dar por hecho nada que no hayan confirmado ellos.',
    `Propuesta: «Os podríamos preparar ${s.pitch}. ¿Os parece que os mande una propuesta concreta?»`,
    'Cierre: pedir el correo al que enviar la propuesta y el permiso para enviarla. Si dicen que no, agradecer y anotar «no contactar».',
  ]
  return {
    service: scoring.service.id,
    serviceName: s.name,
    title: `${s.name} · ${b.name}`,
    summary,
    diagnosis,
    proposalText,
    arguments: [...(hook ? [`Dato verificado: ${hook}`] : []), ...s.benefits],
    objections: s.objections.map(([objection, answer]) => ({ objection, answer })),
    callScript,
    budget,
    nextSteps: ['Confirmar un contacto comercial', 'Llamar o escribir solo con autorización', 'Enviar la propuesta si muestran interés'],
    warnings,
    example: b.example,
  }
}
