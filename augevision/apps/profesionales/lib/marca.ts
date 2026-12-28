import { LOGO as L, SIMBOLO as S } from "@augevision/core/marca";
import { fotos } from "@augevision/core/fotos";
import type { Foto } from "@augevision/core";
type Recurso = { src: string; width: number; height: number };
/** Logotipo oficial. Sus colores necesitan fondo blanco: no se recolorea ni se deforma. */
export const LOGO = { src: (L.archivo as Recurso).src, ancho: L.ancho, alto: L.alto };
export const SIMBOLO = { src: (S.archivo as Recurso).src, ancho: S.ancho, alto: S.alto };
export const foto = (n: Foto) => fotos[n] as Recurso;
