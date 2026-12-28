import { LOGO } from "@/lib/marca";
/* eslint-disable @next/next/no-img-element */
export const Marca = ({ oscuro }: { oscuro?: boolean }) =>
  LOGO ? <img className="logo" src={oscuro ? LOGO.sobreOscuro : LOGO.sobreClaro} width={LOGO.ancho} height={LOGO.alto} alt="Augevisión" /> : <span className="marca">Augevisión</span>;
