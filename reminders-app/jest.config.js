/** Pruebas de la lógica (dominio, servicios, IA, JARVIS). Zona horaria fija con DST para probar cambios de hora. */
process.env.TZ = 'Europe/Madrid';
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
  clearMocks: true,
  moduleNameMapper: { '^expo/virtual/env$': '<rootDir>/tests/helpers/env.js' },
};
