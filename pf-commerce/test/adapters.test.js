import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { ModelError, callAnthropic, callGemini, callOllama, callOpenAI } from '../src/models/adapters.js'
import { fakeFetch } from './helpers.js'

const base = { system: 'sistema', prompt: 'hola', maxTokens: 50, timeoutMs: 5000 }

test('GPT, Gemini y Ollama: formato de petición y lectura de consumo', async () => {
  let f = fakeFetch(() => ({ json: { choices: [{ message: { content: 'ok-gpt' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } } }))
  assert.deepEqual(await callOpenAI({ ...base, apiKey: 'k', model: 'm', fetchImpl: f }), { text: 'ok-gpt', inputTokens: 5, outputTokens: 2 })
  assert.equal(f.calls[0].url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(f.calls[0].headers.authorization, 'Bearer k')
  f = fakeFetch(() => ({ json: { candidates: [{ content: { parts: [{ text: 'ok-gem' }] } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 3 } } }))
  assert.deepEqual(await callGemini({ ...base, apiKey: 'g', model: 'flash', fetchImpl: f }), { text: 'ok-gem', inputTokens: 4, outputTokens: 3 })
  assert.match(f.calls[0].url, /models\/flash:generateContent$/)
  assert.equal(f.calls[0].headers['x-goog-api-key'], 'g')
  f = fakeFetch(() => ({ json: { message: { content: 'ok-local' }, prompt_eval_count: 9, eval_count: 1 } }))
  assert.deepEqual(await callOllama({ ...base, baseUrl: 'http://o.test', model: 'llama', fetchImpl: f }), { text: 'ok-local', inputTokens: 9, outputTokens: 1 })
  assert.equal(f.calls[0].body.stream, false)
  await assert.rejects(() => callOpenAI({ ...base, apiKey: 'k', model: 'm', fetchImpl: fakeFetch(() => ({ status: 429 })) }), (e) => e instanceof ModelError && e.retryable)
})

test('Claude con el SDK oficial (contra un servidor local falso)', async (t) => {
  let sdk = true
  try {
    await import('@anthropic-ai/sdk')
  } catch {
    sdk = false
  }
  if (!sdk) return t.skip('@anthropic-ai/sdk no instalado')
  let seen
  const server = http.createServer((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c))
    req.on('end', () => {
      seen = { url: req.url, key: req.headers['x-api-key'] ?? String(req.headers.authorization ?? '').replace(/^Bearer /, ''), h: Object.keys(req.headers), body: JSON.parse(b) }
      const stop = seen.body.messages[0].content === 'rechaza' ? 'refusal' : 'end_turn'
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: seen.body.model, content: [{ type: 'text', text: 'hola desde claude' }], stop_reason: stop, usage: { input_tokens: 12, output_tokens: 4 } }))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  try {
    const baseURL = `http://127.0.0.1:${server.address().port}`
    const r = await callAnthropic({ ...base, apiKey: 'sk-ant-test', model: 'claude-sonnet-5-5', baseURL })
    assert.deepEqual(r, { text: 'hola desde claude', inputTokens: 12, outputTokens: 4 })
    assert.equal(seen.url, '/v1/messages')
    assert.equal(seen.key, 'sk-ant-test')
    assert.equal(seen.body.model, 'claude-sonnet-5-5')
    assert.equal(seen.body.system, 'sistema')
    await assert.rejects(() => callAnthropic({ ...base, prompt: 'rechaza', apiKey: 'k', model: 'claude-opus-5-5', baseURL }), /refusal/)
  } finally {
    server.close()
  }
})
