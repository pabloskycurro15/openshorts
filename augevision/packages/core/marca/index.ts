/// <reference path="../imagenes.d.ts" />
// Logotipo oficial de la clínica, recortado sin retoques del cierre de su vídeo corporativo.
// No recolorear, deformar ni redibujar. Sustituir por el original vectorial cuando se disponga de él.
import logo from "./logo.png";
import sinFondo from "./logo-sin-fondo.png";
import simbolo from "./simbolo.png";

export const LOGO = { archivo: logo as unknown, ancho: 806, alto: 384 };
/** El mismo logotipo sin el blanco de alrededor, para ponerlo directamente sobre fondos muy claros. Sobre blanco es idéntico al original. */
export const LOGO_SIN_FONDO = { ...LOGO, archivo: sinFondo as unknown };
export const SIMBOLO = { archivo: simbolo as unknown, ancho: 427, alto: 262 };
