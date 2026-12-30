import type { Metadata, Viewport } from "next";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./globals.css";
import { ClaveRobots } from "@/components/robots";
import { Trabajador } from "@/components/trabajador";
import { entorno } from "@/lib/entorno";

export const metadata: Metadata = {
  title: { default: "Augevisión Profesionales", template: "%s · Augevisión" }, robots: { index: false, follow: false },
  icons: { icon: "/iconos/icono-192.png", apple: "/iconos/apple-180.png" }, appleWebApp: { capable: true, title: "Augevisión", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1, viewportFit: "cover" };
// Todas las páginas dependen de la sesión y del nonce de la CSP.
export const dynamic = "force-dynamic";

export default function Raiz({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body><ClaveRobots clave={entorno.captcha}>{children}</ClaveRobots><Trabajador /></body></html>;
}
