import { authorizerCli } from './core/main.js'
import { def } from './def.js'

if (process.argv[2] === 'autorizador') await authorizerCli(def)
else {
  console.error('Uso: npm run autorizador')
  process.exitCode = 1
}
