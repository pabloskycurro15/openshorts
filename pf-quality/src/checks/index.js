// Registro de comprobaciones automáticas. Cada una indica a qué criterio de calidad contribuye.
import { BUSINESS } from './business.js'
import { DATA } from './data.js'
import { GENERAL } from './general.js'
import { WEB } from './web.js'

export const CHECKS = [...GENERAL, ...WEB, ...BUSINESS, ...DATA]
export const checksFor = (type) => CHECKS.filter((c) => c.types.includes('*') || c.types.includes(type))
