import { Linking } from "react-native";
import { color, enlaceTelefono } from "@augevision/core";
import { useClinica } from "@/lib/clinica";
import { Foto, Icono, Pantalla, T } from "@/ui/base";
import { Enlace, Espera } from "@/ui/clinica";
export default function Contacto() {
  const { clinica } = useClinica();
  if (!clinica) return <Espera />;
  const c = clinica.contacto, limpia = (u: string) => u.replace(/^https:\/\/(www\.)?/, "");
  const V = [["telefono", "Teléfono", c.telefono, enlaceTelefono(c.telefono)], ["telefono", "Móvil", c.movil, c.movil && enlaceTelefono(c.movil)], ["correo", "Correo para citas", c.correo, `mailto:${c.correo}`],
    ["mapa", "Cómo llegar", c.direccion, c.mapa], ["enlace", "Web", c.web && limpia(c.web), c.web], ["enlace", "Facebook", c.facebook && limpia(c.facebook), c.facebook], ["enlace", "Instagram", c.instagram && limpia(c.instagram), c.instagram]] as const;
  return (
    <Pantalla arriba={false} contenido={{ gap: 10 }}><Foto n="fachada" descrita="Fachada de Augevisión en la calle Eslava" style={{ width: "100%", aspectRatio: 16 / 10, borderRadius: 18 }} /><T t="titulo">Estamos en Málaga</T>
      {V.map(([icono, titulo, valor, url]) => valor && url && <Enlace key={titulo} icono={<Icono n={icono} c={color.morado} />} titulo={titulo} nota={valor} accion={titulo === "Teléfono" || titulo === "Móvil" ? "Llamar" : titulo === "Correo para citas" ? "Escribir" : titulo === "Cómo llegar" ? "Ver el mapa" : "Abrir"} onPress={() => void Linking.openURL(url).catch(() => {})} />)}
    </Pantalla>
  );
}
