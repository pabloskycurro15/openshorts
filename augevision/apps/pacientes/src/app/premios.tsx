import { useRef, useState } from "react";
import { Pressable, View, type ScrollViewInstance } from "react-native";
import { color, LISTA_PREMIOS, PREMIOS, siguientePremio, type IdPremio, type TipoPremio } from "@augevision/core";
import { usePoner, useDias } from "@/lib/premios";
import { useMascota } from "@/lib/sesion";
import { Entrar } from "@/ui/aparecer";
import { Avance, Aviso, F, Icono, Pantalla, T, Titular } from "@/ui/base";
import { Mascota, type Viste } from "@/ui/mascota";
import { Marco } from "@/ui/ojos";
import { Vaiven } from "@/ui/vivo";

const GRUPOS = [["accesorio", "Para ponerse", "Sin nada"], ["color", "Colores", "El suyo"]] as const, cuantos = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
function Ficha({ orden, nombre, pie, puesto, probando, falta, etiqueta, onPress, viste }: { orden: number; nombre: string; pie: string; puesto: boolean; probando?: boolean; falta?: boolean; etiqueta: string; onPress: () => void; viste: Viste }) {
  return (
    <View style={{ width: "33.33%", paddingHorizontal: 5 }}><Entrar orden={orden % 6}><Pressable accessibilityRole={falta ? "button" : "radio"} accessibilityState={falta ? undefined : { checked: puesto }} aria-checked={falta ? undefined : puesto} accessibilityLabel={etiqueta} onPress={onPress}
      style={({ pressed }) => ({ alignItems: "center", paddingTop: 8, paddingBottom: 10, paddingHorizontal: 4, borderRadius: 20, backgroundColor: color.blanco, borderWidth: 2.5, borderStyle: probando ? "dashed" : "solid", borderColor: puesto || probando ? color.morado : "transparent", transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <View style={{ opacity: falta ? 0.42 : 1 }}><Mascota nivel={1} lado={96} quieta {...viste} /></View>
      {puesto ? <Vaiven segundos={1.6} escala={1.12} style={{ position: "absolute", right: 7, top: 7, width: 26, height: 26, borderRadius: 13, backgroundColor: color.morado, alignItems: "center", justifyContent: "center" }}><Icono n="hecho" c="#fff" t={17} /></Vaiven>
        : falta && <View style={{ position: "absolute", right: 7, top: 7, width: 26, height: 26, borderRadius: 13, backgroundColor: color.azul100, alignItems: "center", justifyContent: "center" }}><Icono n="clave" c={color.azul900} t={16} /></View>}
      <T t="nota" c={puesto ? color.morado : color.tinta} style={{ fontFamily: F.s, textAlign: "center", minHeight: 38 }}>{nombre}</T><T t="nota" c={puesto ? color.morado : color.tinta2} style={{ fontSize: 13, lineHeight: 17, textAlign: "center" }}>{pie}</T></Pressable></Entrar></View>
  );
}
/** Los premios de Auge. Los ganados se ponen y se quitan; los que faltan se pueden probar para ver cómo quedan. */
export default function Premios() {
  const m = useMascota(), dias = useDias(), poner = usePoner(), arriba = useRef<ScrollViewInstance>(null);
  const [prueba, setPrueba] = useState<IdPremio | null>(null), [ocupado, setOcupado] = useState(false), [fallo, setFallo] = useState<string | null>(null);
  if (!m) return null;
  const n = dias ?? 0, sigue = siguientePremio(n), antes = LISTA_PREMIOS.filter((p) => p.dias <= n).at(-1)?.dias ?? 0, probado = prueba ? PREMIOS[prueba] : null;
  const lleva = { accesorio: m.viste.accesorio, color: m.viste.tinte }, con = (tipo: TipoPremio, id: IdPremio | null): Viste => (tipo === "color" ? { tinte: id } : { accesorio: id });
  const subir = () => { setFallo(null); arriba.current?.scrollTo({ y: 0, animated: true }); };
  async function vestir(tipo: TipoPremio, id: IdPremio | null) {
    if (ocupado) return;
    subir(); setPrueba(null);
    if (lleva[tipo] === id) return;
    setOcupado(true); setFallo(await poner(tipo, id)); setOcupado(false);
  }
  return (
    <Pantalla arriba={false} ref={arriba}>
      <Marco style={{ alignItems: "center", gap: 8, paddingVertical: 16 }}><View style={{ marginTop: m.etapa === 5 ? 0 : -16 }}><Mascota nivel={m.etapa} lado={210} {...m.viste} {...(probado ? con(probado.tipo, prueba) : {})} /></View>
        <View style={{ alignItems: "center" }}><T t="saludo">{probado ? "Así te quedaría" : "Premios de Auge"}</T><Titular grande accessibilityLiveRegion="polite" style={{ textAlign: "center" }}>{probado ? probado.nombre : dias === null ? " " : `${cuantos(n)} ${n === 1 ? "completo" : "completos"}`}</Titular></View>
        {probado ? <T style={{ textAlign: "center" }}>Te {probado.dias - n === 1 ? "falta" : "faltan"} {cuantos(probado.dias - n)} con todo hecho para ganarlo.</T>
          : dias !== null && <View style={{ alignSelf: "stretch", gap: 6 }}><Avance parte={sigue ? (n - antes) / (sigue.dias - antes) : 1} alto={12} /><T style={{ textAlign: "center" }}>{sigue ? `Con ${cuantos(sigue.dias - n)} más ganas: ${sigue.nombre.toLowerCase()}` : "¡Tienes todos los premios!"}</T></View>}</Marco>
      <Aviso>{fallo}</Aviso>
      {GRUPOS.map(([tipo, titulo, nada]) => <View key={tipo} style={{ gap: 10 }}><Titular>{titulo}</Titular>
        <View accessibilityRole="radiogroup" accessibilityLabel={titulo} style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 }}>
          <Ficha orden={0} nombre={nada} pie={lleva[tipo] ? "Quitar" : "Ahora"} puesto={!lleva[tipo]} etiqueta={nada} onPress={() => void vestir(tipo, null)} viste={{}} />
          {LISTA_PREMIOS.filter((p) => p.tipo === tipo).map((p, i) => { const falta = p.dias - n, puesto = lleva[tipo] === p.id; return falta > 0 && !puesto
            ? <Ficha key={p.id} orden={i + 1} nombre={corto(p.nombre)} pie={dias === null ? " " : `Faltan ${falta}`} puesto={false} falta probando={prueba === p.id} etiqueta={`${p.nombre}. Te faltan ${cuantos(falta)}. Probar`} onPress={() => { subir(); setPrueba(prueba === p.id ? null : p.id); }} viste={con(tipo, p.id)} />
            : <Ficha key={p.id} orden={i + 1} nombre={corto(p.nombre)} pie={puesto ? "Ahora" : "Ganado"} puesto={puesto} etiqueta={p.nombre} onPress={() => void vestir(tipo, p.id)} viste={con(tipo, p.id)} />; })}</View></View>)}
      <T t="nota" style={{ textAlign: "center" }}>Cada día con todo hecho cuenta. Lo que ganas ya no se pierde.</T>
    </Pantalla>
  );
}
const corto = (nombre: string) => nombre.replace(/^Color (.)/, (_, x: string) => x.toUpperCase());
