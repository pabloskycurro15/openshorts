import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { type AssistantStreamEvent, parseSse, refLink, splitCitations } from '../../data/assistant'
import { type AssistantApi, AssistantPage } from './AssistantPage'

vi.mock('../../lib/supabase', () => ({ supabase: null }))

// Identificadores de PRUEBA: no corresponden a registros reales.
const OBS = 'obs:11111111-1111-4111-8111-111111111111'
const SRC = 'src:ine.padron'

describe('datos del asistente', () => {
  it('parsea SSE por trozos, ignora comentarios y eventos inválidos', () => {
    const a = parseSse(': ping\n\ndata: {"type":"text","delta":"Ho"}\n\ndata: {"type":"te')
    expect(a.events).toEqual([{ type: 'text', delta: 'Ho' }])
    const b = parseSse(a.rest + 'xt","delta":"la"}\n\ndata: {"type":"desconocido"}\n\ndata: no-json\n\n')
    expect(b.events).toEqual([{ type: 'text', delta: 'la' }])
    expect(b.rest).toBe('')
  })

  it('separa citas y marcas de cita eliminada', () => {
    expect(splitCitations(`Población 21.000 [${OBS}, ${SRC}] y otra [cita no verificada].`)).toEqual([
      { kind: 'text', text: 'Población 21.000 ' }, { kind: 'cite', refs: [OBS, SRC] }, { kind: 'text', text: ' y otra ' }, { kind: 'unverified' }, { kind: 'text', text: '.' },
    ])
  })

  it('enlaza cada tipo de referencia a su vista', () => {
    expect(refLink('opp:abc')).toBe('/radar?o=abc')
    expect(refLink(OBS)).toBe('/comparar')
    expect(refLink(SRC)).toBe('/datos')
    expect(refLink('xyz')).toBeNull()
  })
})

function api(over: Partial<AssistantApi> = {}): AssistantApi {
  return {
    status: async () => ({ state: 'ready', data: { configured: true, model: 'claude-opus-5-5' } }),
    conversations: async () => ({ state: 'ready', data: [] }),
    messages: async () => ({ state: 'ready', data: [] }),
    ask: async () => undefined,
    ...over,
  }
}

const renderPage = (a: AssistantApi) => render(<MemoryRouter><AssistantPage api={a} /></MemoryRouter>)

describe('AssistantPage', () => {
  it('sin clave de Anthropic explica qué falta y no permite preguntar', async () => {
    renderPage(api({ status: async () => ({ state: 'ready', data: { configured: false, model: 'claude-opus-5-5' } }) }))
    expect(await screen.findByText('Falta la clave de la API de Anthropic')).toBeTruthy()
    expect((screen.getByLabelText('Pregunta') as HTMLTextAreaElement).disabled).toBe(true)
  })

  it('muestra progreso de agentes, texto en streaming y la respuesta final con fuentes verificadas', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    const ask = vi.fn(async (_i: { question: string; conversationId: string | null }, emit: (e: AssistantStreamEvent) => void) => {
      emit({ type: 'run', runId: 'r1', conversationId: 'c1', model: 'claude-opus-5-5' })
      emit({ type: 'plan', tasks: [{ taskId: 't1', agent: 'trend_analyst', question: 'x' }] })
      emit({ type: 'tool', agent: 'trend_analyst', tool: 'indicator_series' })
      emit({ type: 'text', delta: 'Borrador parcial' })
      await gate
      emit({ type: 'agent', taskId: 't1', agent: 'trend_analyst', status: 'ok', findings: 2 })
      emit({
        type: 'final', status: 'partial', error: null,
        usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 },
        agents: [{ agent: 'trend_analyst', status: 'ok', findings: 2, dataGaps: [], error: null }],
        answer: { text: `## Paro\n- Nerja: 1.024 parados [${OBS}, ${SRC}]\n- Otro dato [cita no verificada]`, refs: [{ ref: OBS, label: 'Paro registrado · Nerja · 2026-11-30 (SEPE)' }, { ref: SRC, label: 'Padrón (INE)' }], removedRefs: ['obs:99999999-9999-4999-8999-999999999999'] },
      })
    })
    renderPage(api({ ask }))
    const box = await screen.findByLabelText('Pregunta')
    await waitFor(() => expect((box as HTMLTextAreaElement).disabled).toBe(false))
    fireEvent.change(box, { target: { value: '¿Paro en Nerja?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(await screen.findByText(/Analista de tendencias · trabajando… · 1 consulta/)).toBeTruthy()
    expect(screen.getByText('Borrador parcial')).toBeTruthy()
    release()

    expect(await screen.findByText('Paro registrado · Nerja · 2026-11-30 (SEPE)')).toBeTruthy()
    expect(ask.mock.calls[0]![0]).toEqual({ question: '¿Paro en Nerja?', conversationId: null })
    expect(screen.getByText('cita no verificada')).toBeTruthy()
    expect(screen.getByText(/Se eliminaron 1 referencia/)).toBeTruthy()
    // Las citas del texto apuntan a la lista numerada de fuentes.
    expect(screen.getAllByRole('link', { name: '1' })[0]!.getAttribute('href')).toBe('#ref-1')
    expect(screen.getByText('Paro registrado · Nerja · 2026-11-30 (SEPE)').closest('a')!.getAttribute('href')).toBe('/comparar')
    expect(screen.getByText(/1\.?000 tokens de entrada/)).toBeTruthy()
  })

  it('carga una conversación del historial', async () => {
    renderPage(api({
      conversations: async () => ({ state: 'ready', data: [{ id: 'c9', title: 'Turismo en Nerja', updated_at: '2026-12-20T10:00:00Z' }] }),
      messages: async () => ({ state: 'ready', data: [
        { id: 1, role: 'user', content: { text: '¿Pernoctaciones?' }, created_at: '2026-12-20T10:00:00Z' },
        { id: 2, role: 'assistant', content: { text: 'No se pudo generar la respuesta: x', refs: [], failed: true }, created_at: '2026-12-20T10:00:05Z' },
      ] }),
    }))
    fireEvent.click(await screen.findByText('Turismo en Nerja'))
    expect(await screen.findByText('¿Pernoctaciones?')).toBeTruthy()
    expect(screen.getByText('No se pudo generar la respuesta: x')).toBeTruthy()
  })

  it('un error de la función se muestra sin perder la pregunta del historial', async () => {
    renderPage(api({ ask: async () => { throw new Error('El asistente no está configurado') } }))
    const box = await screen.findByLabelText('Pregunta')
    await waitFor(() => expect((box as HTMLTextAreaElement).disabled).toBe(false))
    fireEvent.change(box, { target: { value: 'Hola' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect((await screen.findByRole('alert')).textContent).toContain('no está configurado')
    expect(screen.getByText('Hola')).toBeTruthy()
  })
})
