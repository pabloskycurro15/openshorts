import type { Metadata, Viewport } from "next";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./globals.css";
import { Trabajador } from "@/components/trabajador";

export const metadata: Metadata = {
  title: { default: "Augevisión Profesionales", template: "%s · Augevisión" }, robots: { index: false, follow: false },
  icons: { icon: "/iconos/icono-192.png", apple: "/iconos/apple-180.png" }, appleWebApp: { capable: true, title: "Augevisión", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0F2733", width: "device-width", initialScale: 1, viewportFit: "cover" };
// Todas las páginas dependen de la sesión y del nonce de la CSP.
export const dynamic = "force-dynamic";

export default function Raiz({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}<Trabajador /></body></html>;
}
