import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, useWindowDimensions, View } from "react-native";
import { coincide, color, enlaceTelefono, fragmento, SECCIONES, seccionesOrden } from "@augevision/core";
import { useClinica } from "@/lib/clinica";
import { useSesion } from "@/lib/sesion";
import { Aparecer } from "@/ui/aparecer";
import { Campo, Hoja, Icono, Lente, Marca, Pantalla, T } from "@/ui/base";
import { TarjetaCita } from "@/ui/cita";
import { Enlace, Espera } from "@/ui/clinica";

export default function Clinica() {
  const { clinica } = useClinica(), { datos } = useSesion(), router = useRouter(), { width } = useWindowDimensions(), [q, setQ] = useState("");
  if (!clinica || !datos) return <Espera arriba />;
  const con = seccionesOrden.filter((s) => clinica.contenidos.some((x) => x.seccion === s)), columnas = width < 360 ? 1 : width >= 600 ? 3 : 2;
  const hallados = q.trim().length > 1 ? clinica.contenidos.filter((x) => coincide(`${x.titulo} ${x.resumen} ${x.cuerpo}`, q)).sort((a, b) => Number(coincide(b.titulo, q)) - Number(coincide(a.titulo, q))) : null;
  return (
    <Pantalla>
      <Hoja style={{ alignItems: "center", paddingVertical: 22 }}><Marca ancho={190} /></Hoja>
      <T t="titulo" style={{ fontSize: 28, lineHeight: 33 }}>Tu clínica</T>
      <Campo etiqueta="Buscar" placeholder="Ambliopía, lentillas…" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" dentro={<View pointerEvents="none" style={{ position: "absolute", right: 16, top: 15 }}><Icono n="buscar" c={color.tinta2} /></View>} />
      {hallados ? <View style={{ gap: 10 }}><T t="nota" accessibilityLiveRegion="polite">{hallados.length === 1 ? "1 resultado" : `${hallados.length} resultados`}</T>
        {hallados.map((x) => <Enlace key={x.id} titulo={x.titulo} nota={fragmento(`${x.resumen}\n${x.cuerpo}`, q, 110) || SECCIONES[x.seccion].titulo} onPress={() => router.push(`/contenido/${x.seccion}/${x.slug}`)} />)}</View>
        : <>
          <Aparecer><TarjetaCita citas={datos.citas} /></Aparecer>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6, rowGap: 12 }}>{con.map((s, i) => (
            <View key={s} style={{ width: `${100 / columnas}%`, paddingHorizontal: 6 }}><Aparecer orden={i}><Pressable accessibilityRole="button" accessibilityLabel={`${SECCIONES[s].titulo}. ${SECCIONES[s].texto}`} onPress={() => router.push(`/apartado/${s}`)} style={({ pressed }) => pressed && { transform: [{ scale: 0.97 }] }}>
              <Hoja style={{ alignItems: "center", paddingVertical: 18, paddingHorizontal: 8 }}><Lente n={SECCIONES[s].foto} lado={96} /><T t="fuerte" numberOfLines={1} adjustsFontSizeToFit>{SECCIONES[s].corto}</T></Hoja></Pressable></Aparecer></View>))}</View>
          <Enlace icono={<Icono n="telefono" c={color.morado} />} titulo="Llamar a la clínica" nota={clinica.contacto.telefono} onPress={() => void Linking.openURL(enlaceTelefono(clinica.contacto.telefono))} />
          <Enlace icono={<Icono n="mapa" c={color.morado} />} titulo="Dónde estamos y contacto" nota={clinica.contacto.direccion} onPress={() => router.push("/contacto")} />
        </>}
    </Pantalla>
  );
}
