// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Adaptadores de proveedores de IA. Todos devuelven { text, inputTokens, outputTokens }.
// Una suscripción a una app (Claude Pro, ChatGPT Plus, Gemini) NO da acceso a la API: cada proveedor
// necesita su propia clave de API (o, en Ollama, un servidor local).

export class ModelError extends Error {
  constructor(message, { retryable = false } = {}) {
    super(message)
    this.retryable = retryable
  }
}

// Claude: SDK oficial de Anthropic (dependencia opcional: npm install).
export async function callAnthropic({ apiKey, model, system, prompt, maxTokens, timeoutMs, client, baseURL }) {
  let c = client
  if (!c) {
    let Anthropic
    try {
      ;({ default: Anthropic } = await import('@anthropic-ai/sdk'))
    } catch {
      throw new ModelError('Falta el paquete @anthropic-ai/sdk (ejecuta npm install)')
    }
    c = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 1, ...(baseURL ? { baseURL } : {}) })
  }
  let msg
  try {
    msg = await c.messages.create({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] })
  } catch (e) {
    throw new ModelError(`Claude: ${e?.status ? `HTTP ${e.status}` : 'sin respuesta'}`, { retryable: !e?.status || e.status >= 500 || e.status === 429 })
  }
  if (msg.stop_reason === 'refusal') throw new ModelError('Claude rechazó la petición (refusal)')
  const text = (msg.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('')
  return { text, inputTokens: msg.usage?.input_tokens ?? null, outputTokens: msg.usage?.output_tokens ?? null }
}

async function postJson(fetchImpl, url, headers, body, timeoutMs, label) {
  let res
  try {
    res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new ModelError(`${label}: sin respuesta`, { retryable: true })
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ModelError(`${label}: HTTP ${res.status}`, { retryable: res.status >= 500 || res.status === 429 })
  return data
}

export async function callOpenAI({ apiKey, model, system, prompt, maxTokens, timeoutMs, fetchImpl = globalThis.fetch }) {
  const d = await postJson(fetchImpl, 'https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${apiKey}` },
    { model, max_completion_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }, timeoutMs, 'GPT')
  return { text: d?.choices?.[0]?.message?.content ?? '', inputTokens: d?.usage?.prompt_tokens ?? null, outputTokens: d?.usage?.completion_tokens ?? null }
}

export async function callGemini({ apiKey, model, system, prompt, maxTokens, timeoutMs, fetchImpl = globalThis.fetch }) {
  const d = await postJson(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': apiKey },
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens } }, timeoutMs, 'Gemini')
  const text = (d?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
  return { text, inputTokens: d?.usageMetadata?.promptTokenCount ?? null, outputTokens: d?.usageMetadata?.candidatesTokenCount ?? null }
}

export async function callOllama({ baseUrl, model, system, prompt, maxTokens, timeoutMs, fetchImpl = globalThis.fetch }) {
  const d = await postJson(fetchImpl, `${baseUrl}/api/chat`, {}, { model, stream: false, options: { num_predict: maxTokens }, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }, timeoutMs, 'Ollama')
  return { text: d?.message?.content ?? '', inputTokens: d?.prompt_eval_count ?? null, outputTokens: d?.eval_count ?? null }
}
