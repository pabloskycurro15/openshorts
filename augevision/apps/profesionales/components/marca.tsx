import { FOTOS, esFoto } from "@augevision/core";
import { foto, LOGO, SIMBOLO } from "@/lib/marca";
import { Iris } from "./iris";
/* eslint-disable @next/next/no-img-element -- next/image escribe estilos en línea y la CSP los prohíbe. */
export const Marca = ({ clase = "logo" }: { clase?: string }) => <img className={clase} src={LOGO.src} width={LOGO.ancho} height={LOGO.alto} alt="Augevisión" fetchPriority="high" />;
export const Simbolo = ({ clase = "simbolo" }: { clase?: string }) => <img className={clase} src={SIMBOLO.src} width={SIMBOLO.ancho} height={SIMBOLO.alto} alt="" />;

/** Fotografía de la clínica. Sin foto asignada se dibuja un iris distinto para cada contenido. */
export function Imagen({ n, semilla = 1, alt, clase = "imagen", urgente }: { n: string | null; semilla?: number; alt?: string; clase?: string; urgente?: boolean }) {
  if (!esFoto(n)) return <span className={`${clase} imagen-iris`}><Iris lado={420} fibras={150} semilla={semilla} pupila={0.3 + (semilla % 5) * 0.04} claro="#A9D0E3" oscuro="#D69BD0" /></span>;
  const f = foto(n);
  return <span className={clase}><img src={f.src} width={f.width} height={f.height} alt={alt ?? FOTOS[n]} loading={urgente ? undefined : "lazy"} decoding="async" /></span>;
}

/** Objetivo óptico: un iris que se abre y enfoca la fotografía que lleva dentro. */
export function Objetivo({ n }: { n: string }) {
  return (
    <div className="objetivo" aria-hidden="true">
      <Iris clase="objetivo-iris" lado={900} fibras={640} pupila={0.63} semilla={11} oscuro="#C077B8" claro="#9CC6DB"><g /></Iris>
      <Imagen n={n} clase="objetivo-foto" alt="" urgente />
      <span className="objetivo-cristal" />
    </div>
  );
}
