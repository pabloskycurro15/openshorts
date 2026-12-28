import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Augevisión Profesionales", short_name: "Augevisión", lang: "es", start_url: "/", display: "standalone",
    background_color: "#0F2733", theme_color: "#0F2733",
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png" }, { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
