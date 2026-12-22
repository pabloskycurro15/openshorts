// Modelos de IA, independientes del proveedor. El agente no llama a ningún proveedor concreto:
// habla con un endpoint HTTP genérico (por ejemplo, el que exponga JARVIS, o un pequeño adaptador
// delante de cualquier API). Sin modelo, se redacta con la plantilla fija o a mano.
//
// Petición:  POST <endpoint>
//   { task: 'write_email', agent: 'pf-email-writer', input: { language, business, service, agency, rules } }
// Respuesta: { subject: string, body: string }
//   body = solo el texto principal (saludo + mensaje). La firma y la baja las añade el agente.

export class ModelError extends Error {}

export class HttpModel {
  constructor({ id, label, endpoint, token, fetchImpl = globalThis.fetch }) {
    Object.assign(this, { id, label: label ?? id, endpoint, token, fetchImpl })
  }

  async writeEmail(input) {
    return this.call('write_email', input)
  }

  // Modo soporte: reescribe la respuesta de PF CLIENT SUPPORT. Mismo contrato de salida { subject, body }.
  async writeSupportEmail(input) {
    return this.call('write_support_email', input)
  }

  async call(task, input) {
    let res
    try {
      res = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(60_000),
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
        body: JSON.stringify({ task, agent: 'pf-email-writer', input }),
      })
    } catch {
      throw new ModelError(`No se pudo contactar con el modelo «${this.id}»`)
    }
    if (res.status !== 200) throw new ModelError(`El modelo «${this.id}» respondió HTTP ${res.status}`)
    const out = await res.json().catch(() => null)
    const subject = typeof out?.subject === 'string' ? out.subject.trim() : ''
    const body = typeof out?.body === 'string' ? out.body.trim() : ''
    if (!subject || !body) throw new ModelError(`El modelo «${this.id}» no devolvió asunto y cuerpo`)
    return { subject: subject.slice(0, 200), body: body.slice(0, 8000) }
  }
}

// Reglas que se envían al modelo junto con los datos. Las mismas reglas se comprueban después
// sobre lo que devuelva (checks.js): el modelo no tiene la última palabra.
export const MODEL_RULES = [
  'Correo profesional, natural, breve (máximo 120 palabras) y en el idioma indicado.',
  'Explica qué ofrece la agencia con el servicio indicado, usando solo su descripción.',
  'Menciona como mucho una oportunidad del negocio, y solo de business.verifiedEvidence. No uses business.hypotheses como hechos.',
  'No inventes datos, cifras, clientes, enlaces, teléfonos ni correos. No prometas resultados.',
  'No digas ni insinúes que conoces al negocio o que habéis hablado antes.',
  'No menciones precios salvo que service.price tenga valor, y entonces úsalo tal cual.',
  'Termina proponiendo un siguiente paso sencillo (responder al correo o una llamada corta).',
  'No incluyas firma ni texto de baja: los añade el sistema.',
]
