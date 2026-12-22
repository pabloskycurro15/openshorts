// PDF solo si hay una herramienta compatible: un Chromium o Chrome en modo headless (PDF_BROWSER o en el PATH).
// No se descarga nada ni se usa ningún servicio externo. Sin navegador, la API responde 501 y el panel ofrece el HTML.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CANDIDATES = ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome']

export function findBrowser(configured, env = process.env) {
  if (configured) return fs.existsSync(configured) ? configured : null
  for (const dir of String(env.PATH ?? '').split(path.delimiter)) {
    for (const name of CANDIDATES) {
      const p = path.join(dir, name)
      try {
        fs.accessSync(p, fs.constants.X_OK)
        return p
      } catch {
        // siguiente
      }
    }
  }
  return null
}

export function pdfStatus(config) {
  const browser = findBrowser(config.pdfBrowser)
  return { available: Boolean(browser), tool: browser ? path.basename(browser) : null, note: browser ? 'PDF con el navegador headless del servidor' : 'Sin herramienta compatible (Chromium o Chrome). Usa la versión HTML e imprímela como PDF desde el navegador, o define PDF_BROWSER.' }
}

export async function htmlToPdf(html, config) {
  const browser = findBrowser(config.pdfBrowser)
  if (!browser) return null
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-commerce-'))
  const input = path.join(dir, 'propuesta.html')
  const output = path.join(dir, 'propuesta.pdf')
  fs.writeFileSync(input, html)
  try {
    await new Promise((resolve, reject) => {
      execFile(browser, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-pdf-header-footer', `--user-data-dir=${path.join(dir, 'perfil')}`, `--print-to-pdf=${output}`, `file://${input}`], { timeout: config.pdfTimeoutMs }, (err) => (err && !fs.existsSync(output) ? reject(new Error(`El navegador no pudo generar el PDF: ${String(err.message).slice(0, 160)}`)) : resolve()))
    })
    return fs.readFileSync(output)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
