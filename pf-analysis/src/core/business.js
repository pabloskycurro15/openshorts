// Copia de pf-core: no editar aquí. Cambia pf-core y ejecuta «node pf-core/sync.mjs».
// Datos del negocio que usan Diseño y Desarrollo. Lo que falta queda marcado como «[PENDIENTE: …]»: nunca se rellena con algo inventado.
import { bad, httpUrl, isObj, list, text } from './util.js'

export const pending = (what) => `[PENDIENTE: ${what}]`
export const PENDING = /\[PENDIENTE: ([^\]]+)\]/g
export const pendingIn = (files) => [...new Set(Object.values(files).flatMap((f) => [...f.matchAll(PENDING)].map((m) => m[1])))]

export function parseBusiness(b, { required = true } = {}) {
  const x = isObj(b) ? b : {}
  const phone = text(x.phone, 'business.phone', { max: 30 })
  if (phone && !/^\+?[\d\s().-]{6,}$/.test(phone)) throw bad('business.phone no parece un teléfono')
  const email = text(x.email, 'business.email', { max: 120 })
  if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email)) throw bad('business.email no parece un correo')
  return {
    name: text(x.name, 'business.name', { max: 80, required }), sector: text(x.sector, 'business.sector', { max: 80 }), city: text(x.city, 'business.city', { max: 80 }), address: text(x.address, 'business.address', { max: 160 }),
    phone, email, hours: list(x.hours, 'business.hours', { max: 14 }).map((h, i) => text(h, `business.hours[${i}]`, { max: 100, required: true })), mapUrl: httpUrl(x.mapUrl, 'business.mapUrl'),
  }
}
export function parseServices(v) {
  return list(v, 'services', { max: 24 }).map((s, i) => {
    if (!isObj(s)) throw bad(`services[${i}] debe ser {name, description?, price?}`)
    return { name: text(s.name, `services[${i}].name`, { max: 80, required: true }), description: text(s.description, `services[${i}].description`, { max: 400 }), price: text(s.price, `services[${i}].price`, { max: 40 }) }
  })
}
