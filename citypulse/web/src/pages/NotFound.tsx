import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <section className="p-10">
      <h1 className="text-2xl font-semibold">Página no encontrada</h1>
      <Link to="/" className="mt-4 inline-block text-pulse-400 hover:underline">Volver al centro de control</Link>
    </section>
  )
}
