/// <reference path="../imagenes.d.ts" />
// Mapa de fotografías. Next lo resuelve a rutas y Metro a recursos nativos: cada aplicación
// lo adapta a su componente de imagen. Al añadir una, darla de alta también en FOTOS (src/clinica.ts).
import type { Foto } from "../src/clinica";
import barraDeEquilibrio from "./barra-de-equilibrio.webp";
import cervical from "./cervical.webp";
import cordonDeBrock from "./cordon-de-brock.webp";
import cuaderno from "./cuaderno.webp";
import equipo from "./equipo.webp";
import equipo1 from "./equipo-1.webp";
import equipo2 from "./equipo-2.webp";
import equipo3 from "./equipo-3.webp";
import equipo4 from "./equipo-4.webp";
import fachada from "./fachada.webp";
import flippers from "./flippers.webp";
import foroptero from "./foroptero.webp";
import fototerapia from "./fototerapia.webp";
import gafas from "./gafas.webp";
import lentesDePrueba from "./lentes-de-prueba.webp";
import lentilla from "./lentilla.webp";
import lentillaMano from "./lentilla-mano.webp";
import lentillaReflejo from "./lentilla-reflejo.webp";
import letras from "./letras.webp";
import letrasAmbliopia from "./letras-ambliopia.webp";
import letrasEstrabismo from "./letras-estrabismo.webp";
import mesaDeTrabajo from "./mesa-de-trabajo.webp";
import ojo from "./ojo.webp";
import ojoMedida from "./ojo-medida.webp";
import postura from "./postura.webp";
import posturaReticula from "./postura-reticula.webp";
import salaAcristalada from "./sala-acristalada.webp";
import salaAmplia from "./sala-amplia.webp";
import salaDeEspera from "./sala-de-espera.webp";
import salaDePostura from "./sala-de-postura.webp";
import salaDeTerapia from "./sala-de-terapia.webp";

export const fotos: Record<Foto, unknown> = {
  "barra-de-equilibrio": barraDeEquilibrio,
  "cervical": cervical,
  "cordon-de-brock": cordonDeBrock,
  "cuaderno": cuaderno,
  "equipo": equipo,
  "equipo-1": equipo1,
  "equipo-2": equipo2,
  "equipo-3": equipo3,
  "equipo-4": equipo4,
  "fachada": fachada,
  "flippers": flippers,
  "foroptero": foroptero,
  "fototerapia": fototerapia,
  "gafas": gafas,
  "lentes-de-prueba": lentesDePrueba,
  "lentilla": lentilla,
  "lentilla-mano": lentillaMano,
  "lentilla-reflejo": lentillaReflejo,
  "letras": letras,
  "letras-ambliopia": letrasAmbliopia,
  "letras-estrabismo": letrasEstrabismo,
  "mesa-de-trabajo": mesaDeTrabajo,
  "ojo": ojo,
  "ojo-medida": ojoMedida,
  "postura": postura,
  "postura-reticula": posturaReticula,
  "sala-acristalada": salaAcristalada,
  "sala-amplia": salaAmplia,
  "sala-de-espera": salaDeEspera,
  "sala-de-postura": salaDePostura,
  "sala-de-terapia": salaDeTerapia,
};
