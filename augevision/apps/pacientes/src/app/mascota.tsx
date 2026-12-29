import { View } from "react-native";
import { useRouter } from "expo-router";
import { color, ETAPAS, LISTA_PREMIOS, siguientePremio } from "@augevision/core";
import { useDias } from "@/lib/premios";
import { useMascota } from "@/lib/sesion";
import { Aparecer, Entrar } from "@/ui/aparecer";
import { Avance, Boton, Hoja, Icono, Pantalla, T, Titular } from "@/ui/base";
import { Mascota } from "@/ui/mascota";
import { Marco } from "@/ui/ojos";

const REGLAS = [["hecho", "Cada día que completas lo que te toca, Auge gana fuerza."], ["reloj", "Los días de descanso no cuentan: no gana ni pierde."], ["fuerza", "Si te saltas un día, baja una etapa. No empieza de cero."]] as const;
/** La mascota de la racha y todo lo que puede llegar a ser. */
export default function TuMascota() {
  const m = useMascota(), dias = useDias(), router = useRouter();
  if (!m) return null;
  const sigue = siguientePremio(dias ?? 0), ganados = LISTA_PREMIOS.filter((p) => p.dias <= (dias ?? 0)).length;
  return (
    <Pantalla arriba={false}>
      <View style={{ alignItems: "center", gap: 10 }}><Aparecer escala style={{ marginTop: m.etapa === 5 ? 0 : -30 }}><Mascota nivel={m.etapa} lado={250} {...m.viste} /></Aparecer>
        <View style={{ alignItems: "center" }}><T t="saludo">{m.seguidos}</T><Titular grande style={{ textAlign: "center" }}>{ETAPAS[m.etapa]!.nombre}</Titular></View>
        <View style={{ alignSelf: "stretch", gap: 6 }}><Avance parte={m.parte} alto={12} /><T style={{ textAlign: "center" }}>{m.meta}</T></View></View>
      <Marco style={{ gap: 12 }}><View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {sigue && dias !== null && <Mascota nivel={1} lado={92} quieta {...(sigue.tipo === "color" ? { tinte: sigue.id } : { accesorio: sigue.id })} />}
        <View style={{ flex: 1 }}><T t="saludo">Premios de Auge</T><Titular>{dias === null ? " " : ganados === LISTA_PREMIOS.length ? "¡Los tienes todos!" : `Tienes ${ganados} de ${LISTA_PREMIOS.length}`}</Titular>{sigue && dias !== null && <T t="nota">Con {sigue.dias - dias} {sigue.dias - dias === 1 ? "día" : "días"} más: {sigue.nombre.toLowerCase()}</T>}</View></View>
        <Boton onPress={() => router.push("/premios")}>Vestir a Auge</Boton></Marco>
      <Titular style={{ marginTop: 6 }}>Así va creciendo</Titular>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 }}>{ETAPAS.map((e, i) => { const tiene = i <= m.etapa, es = i === m.etapa; return (
        <View key={e.nombre} style={{ width: "33.33%", paddingHorizontal: 5 }}><Entrar orden={i}><View style={{ alignItems: "center", gap: 2, paddingTop: 6, paddingBottom: 10, paddingHorizontal: 4, borderRadius: 20, backgroundColor: color.blanco, borderWidth: 2.5, borderColor: es ? color.morado : "transparent" }}>
          <View style={{ opacity: tiene ? 1 : 0.3 }}><Mascota nivel={i} lado={92} quieta /></View>
          <T t="fuerte" c={es ? color.morado : color.tinta} style={{ fontSize: 14, lineHeight: 18, textAlign: "center" }}>{e.nombre}</T><T t="nota" style={{ fontSize: 13, lineHeight: 17, textAlign: "center" }}>{es ? "Ahora" : e.dias ? `${e.dias} ${e.dias === 1 ? "día" : "días"}` : "Al empezar"}</T></View></Entrar></View>); })}</View>
      <Hoja style={{ gap: 12 }}><Titular>Cómo gana fuerza</Titular>{REGLAS.map(([icono, texto]) => <View key={icono} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: color.morado }}><Icono n={icono} c="#fff" t={20} /></View><T style={{ flex: 1 }}>{texto}</T></View>)}</Hoja>
    </Pantalla>
  );
}
