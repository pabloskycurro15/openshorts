import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Augevisión Profesionales", short_name: "Augevisión", lang: "es", id: "/", start_url: "/", scope: "/", categories: ["medical", "productivity"], display: "standalone",
    background_color: "#FFFFFF", theme_color: "#FFFFFF",
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png" }, { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png" },
      { src: "/iconos/adaptable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Pacientes", url: "/pacientes" }, { name: "Citas", url: "/citas" }, { name: "La clínica", url: "/clinica" }],
  };
}
