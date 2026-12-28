import { useId, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient as Tono, Path, RadialGradient, Stop } from "react-native-svg";
import { ETAPAS, iris } from "@augevision/core";
import { Girar, Parpadeo, Vaiven } from "./vivo";

// Auge, la mascota de la racha. Todo sale de la app: el cerebro y el ojo del logotipo, las rayitas del iris, el cordón de Brock, la lente de pruebas y la letra E.
const CX = 120, OJO = 112, AZUL = "#2C6B86", CIELO = "#BDE4F6", TINTA = "#0B1826", MORADO = "#72246C", BRAZO = "#8E86D4";
/** Hombros, cadera, grosor del brazo, bíceps y tamaño de cada nivel. */
const CUERPO = [[39, 43, 9, 0, 0.86], [43, 43, 12, 0, 0.92], [47, 43, 15, 0, 0.95], [52, 42, 19, 11, 0.98], [57, 42, 23, 14, 1], [60, 43, 24, 15, 1]] as const;
type Punto = readonly [number, number];
/** Hombro, codo y mano del brazo derecho e izquierdo, medidos desde el centro. */
const BRAZOS: readonly (readonly [readonly [Punto, Punto, Punto], readonly [Punto, Punto, Punto]])[] = [
  [[[38, 132], [54, 150], [47, 172]], [[-38, 132], [-54, 150], [-47, 172]]],
  [[[42, 130], [76, 128], [82, 92]], [[-42, 132], [-64, 152], [-52, 172]]],
  [[[46, 128], [84, 144], [50, 170]], [[-46, 128], [-84, 144], [-50, 170]]],
  [[[50, 130], [95, 136], [90, 92]], [[-50, 130], [-95, 136], [-90, 92]]],
  [[[55, 128], [101, 134], [95, 86]], [[-55, 128], [-101, 134], [-95, 86]]],
  [[[58, 122], [96, 88], [54, 24]], [[-58, 122], [-96, 88], [-54, 24]]],
];
const silueta = (h: number, c: number) => `M${CX} 60C${CX + h} 60 ${CX + h * 1.12} 88 ${CX + h * 1.08} 116C${CX + h * 1.02} 152 ${CX + c} 164 ${CX + c * 0.9} 182Q${CX + c * 0.7} 197 ${CX} 197Q${CX - c * 0.7} 197 ${CX - c * 0.9} 182C${CX - c} 164 ${CX - h * 1.02} 152 ${CX - h * 1.08} 116C${CX - h * 1.12} 88 ${CX - h} 60 ${CX} 60Z`;

const Mueve = ({ quieta, children, ...p }: React.ComponentProps<typeof Vaiven> & { quieta?: boolean }) => quieta ? <View style={p.style}>{children}</View> : <Vaiven {...p}>{children}</Vaiven>;
const Rueda = ({ quieta, children, ...p }: React.ComponentProps<typeof Girar> & { quieta?: boolean }) => quieta ? <View style={p.style}>{children}</View> : <Girar {...p}>{children}</Girar>;
/** Seis etapas, de 0 a 5. Con `quieta` no se mueve: para enseñar varias a la vez. Con `busto`, sin brazos, capa ni pesas: para asomarse. */
export function Mascota({ nivel, lado, quieta, busto }: { nivel: number; lado: number; quieta?: boolean; busto?: boolean }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`, n = Math.max(0, Math.min(5, Math.round(nivel))), [h, c, g, b, t] = CUERPO[n]!, u = lado / 240, fuerte = n >= 3, r = n ? 34 : 32, cuerpo = silueta(h, c);
  const capa = (hijos: ReactNode) => <Svg width={lado} height={lado} viewBox="0 -14 240 240" style={StyleSheet.absoluteFill} accessible={false}>{hijos}</Svg>;
  const dentro = (x: number, y: number, r: number) => ({ position: "absolute", left: (x - r) * u, top: (y + 14 - r) * u, width: r * 2 * u, height: r * 2 * u }) as const;
  const tonos = <Defs>
    <Tono id={`${id}c`} x1="0.1" y1="0" x2="0.85" y2="1"><Stop offset="0" stopColor="#8CCBE8" /><Stop offset="0.5" stopColor="#8E8AD6" /><Stop offset="1" stopColor="#B565AC" /></Tono>
    <Tono id={`${id}k`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#97468F" /><Stop offset="1" stopColor="#4A2F63" /></Tono>
    <RadialGradient id={`${id}o`} cx="0.42" cy="0.36" r="0.7"><Stop offset="0.6" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#CBD3EC" /></RadialGradient>
    <ClipPath id={`${id}s`}><Path d={cuerpo} /></ClipPath></Defs>;
  const bola = (x: number, y: number, r: number, f: string) => <G key={`${x}${y}`}><Circle cx={x} cy={y} r={r} fill={f} /><Ellipse cx={x - r * 0.32} cy={y - r * 0.36} rx={r * 0.28} ry={r * 0.2} fill="#fff" opacity={0.85} /></G>;
  // El bíceps es un bulto del propio brazo: se separa del hueso hacia arriba o hacia fuera según cómo esté doblado.
  const brazo = ([a, k, m]: readonly [Punto, Punto, Punto], i: number) => {
    const x = (p: Punto) => CX + p[0], dx = k[0] - a[0], dy = k[1] - a[1], l = Math.hypot(dx, dy), s = i ? -1 : 1, px = (dy / l) * s, py = (-dx / l) * s, bx = (x(a) + x(k)) / 2 + dx * 0.12 + px * g * 0.42, by = (a[1] + k[1]) / 2 + dy * 0.12 + py * g * 0.42, giro = (Math.atan2(dy, dx) * 180) / Math.PI, mano = g * 0.55 + 4;
    return (
      <G key={i}><Path d={`M${x(a)} ${a[1]}L${x(k)} ${k[1]}`} stroke={BRAZO} strokeWidth={g} strokeLinecap="round" /><Path d={`M${x(k)} ${k[1]}L${x(m)} ${m[1]}`} stroke={BRAZO} strokeWidth={g * (b ? 0.84 : 1)} strokeLinecap="round" />
        {!!b && <><Ellipse cx={bx} cy={by} rx={l * 0.36} ry={b} fill={BRAZO} transform={`rotate(${giro} ${bx} ${by})`} /><Path d={`M${bx - l * 0.17} ${by - b * 0.52}Q${bx} ${by - b * 0.98} ${bx + l * 0.17} ${by - b * 0.52}`} stroke="#fff" strokeOpacity={0.5} strokeWidth={2.6} strokeLinecap="round" fill="none" transform={`rotate(${n === 5 ? s * 48 : giro > 90 || giro < -90 ? giro - 180 : giro} ${bx} ${by})`} /></>}
        <Circle cx={x(m)} cy={m[1]} r={mano} fill="#B2A9EC" /><Path d={`M${x(m) - mano * 0.42} ${m[1] - 2.500}h${mano * 0.84}M${x(m) - mano * 0.34} ${m[1] + 3}h${mano * 0.68}`} stroke="#6D62B0" strokeOpacity={0.55} strokeWidth={1.8} strokeLinecap="round" /></G>);
  };
  const rayos = Array.from({ length: 9 }, (_, i) => { const a = ((-160 + i * 17.5) * Math.PI) / 180, l = i % 2 ? 9 : 12; return `M${CX + Math.cos(a) * (r + 2)} ${OJO + Math.sin(a) * (r + 2)}L${CX + Math.cos(a) * (r + l)} ${OJO + Math.sin(a) * (r + l)}`; }).join("");
  const parpado = `M${CX - r - 1} ${OJO}A${r + 1} ${r + 1} 0 0 1 ${CX + r + 1} ${OJO}`;
  return (
    <View pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={`Auge, tu mascota: ${ETAPAS[n]!.nombre.toLowerCase()}`} style={{ width: lado, height: lado, flexShrink: 0, transform: [{ scale: busto ? 1 : t }], transformOrigin: "50% 97%" }}>
      {n === 5 && !busto && <Rueda quieta={quieta} segundos={60} style={dentro(CX, 104, 118)}><Svg width={236 * u} height={236 * u} viewBox="-118 -118 236 236">{Array.from({ length: 40 }, (_, i) => { const a = (i * Math.PI) / 20, d = i % 2 ? 100 : 94; return <Path key={i} d={`M${Math.cos(a) * d} ${Math.sin(a) * d}L${Math.cos(a) * 115} ${Math.sin(a) * 115}`} stroke={i < 20 ? "#D89AD0" : "#8FD0EA"} strokeWidth={4} strokeLinecap="round" />; })}</Svg></Rueda>}
      {n >= 4 && !busto && <Mueve quieta={quieta} segundos={2.4} giro={2.5} escala={1.02} style={StyleSheet.absoluteFill}>{capa(<>{tonos}<Path d={`M${CX - 46} 112Q${CX - 74} 150 ${CX - 88} 200q11 9 22 0t22 0t22 0t22 0t22 0t22 0t22 0t22 0Q${CX + 74} 150 ${CX + 46} 112Z`} fill={`url(#${id}k)`} /><Path d={`M${CX - 62} 146Q${CX - 74} 172 ${CX - 78} 196M${CX + 62} 146Q${CX + 74} 172 ${CX + 78} 196`} stroke="#D89AD0" strokeOpacity={0.6} strokeWidth={3} strokeLinecap="round" fill="none" /></>)}</Mueve>}
      <Mueve quieta={quieta} segundos={n === 5 ? 1.1 : 1.7} y={n ? -3 * u : 1.5 * u} escala={1.012} style={StyleSheet.absoluteFill}>
        {capa(<>{tonos}
          <Path d={`M${CX - 19} 188V210M${CX + 19} 188V210`} stroke="#7A5BB0" strokeWidth={g * 0.5 + 9} strokeLinecap="round" />
          <Path d={`M${CX - 44} 217q0-13 15-13h10q9 0 9 13ZM${CX + 44} 217q0-13-15-13h-10q-9 0-9 13Z`} fill={MORADO} /><Path d={`M${CX - 43} 218H${CX - 11}M${CX + 11} 218H${CX + 43}`} stroke="#EAF3F8" strokeWidth={4} strokeLinecap="round" />
          {n === 2 && !busto && BRAZOS[n]!.map(brazo)}
          <Path d={cuerpo} fill={`url(#${id}c)`} />
          <G clipPath={`url(#${id}s)`}><Ellipse cx={CX - h * 0.62} cy={84} rx={h * 0.34} ry={20} fill="#fff" opacity={0.22} transform={`rotate(-24 ${CX - h * 0.62} 84)`} /><Path d={`M${CX - 80} 186q20-13 40 0t40 0t40 0t40 0V210H${CX - 80}Z`} fill={MORADO} opacity={0.28} />
            {n >= 4 && <Path d={`M${CX - 80} 172Q${CX} 188 ${CX + 80} 172V184Q${CX} 200 ${CX - 80} 184Z`} fill="#3F2B5E" />}</G>
          <Circle cx={CX - 27} cy={64} r={13} fill={AZUL} /><Circle cx={CX - 17} cy={50} r={14} fill={AZUL} /><Circle cx={CX} cy={45} r={15} fill={AZUL} /><Circle cx={CX + 17} cy={50} r={14} fill={AZUL} /><Circle cx={CX + 27} cy={64} r={13} fill={AZUL} /><Ellipse cx={CX} cy={62} rx={27} ry={15} fill={AZUL} />
          <Path d={`M${CX} 33V70M${CX - 9} 40q-10 1-9 10q-11 0-11 10M${CX - 9} 58q-8 0-9 8M${CX + 9} 40q10 1 9 10q11 0 11 10M${CX + 9} 58q8 0 9 8`} stroke={CIELO} strokeWidth={3} strokeLinecap="round" fill="none" />
          <Path d={rayos} stroke="#fff" strokeOpacity={0.9} strokeWidth={3.4} strokeLinecap="round" />
          <Circle cx={CX} cy={OJO} r={r} fill={`url(#${id}o)`} />
          <Ellipse cx={CX - 33} cy={150} rx={7} ry={4.5} fill="#F3B6EA" opacity={0.75} /><Ellipse cx={CX + 33} cy={150} rx={7} ry={4.5} fill="#F3B6EA" opacity={0.75} />
          {n === 0 ? <Ellipse cx={CX} cy={160} rx={5} ry={6} fill="#4A2F63" /> : fuerte ? <><Path d={`M${CX - 15} 154Q${CX} 157 ${CX + 15} 154Q${CX + 12} 171 ${CX} 171Q${CX - 12} 171 ${CX - 15} 154Z`} fill="#4A2F63" /><Path d={`M${CX - 12} 155.500Q${CX} 158 ${CX + 12} 155.500L${CX + 11} 159.500Q${CX} 162 ${CX - 11} 159.500Z`} fill="#fff" /></> : <Path d={`M${CX - 12} 155Q${CX} ${n === 1 ? 165 : 169} ${CX + 12} 155`} stroke="#4A2F63" strokeWidth={4} strokeLinecap="round" fill="none" />}
          {n >= 4 && !busto && <><Circle cx={CX} cy={184} r={12} fill="#F8FBFF" stroke="#8FD0EA" strokeWidth={3} /><Path d={`M${CX - 5} 177.500H${CX + 5}V180.500H${CX - 1.5}V182.700H${CX + 4}V185.500H${CX - 1.5}V187.800H${CX + 5}V190.800H${CX - 5}Z`} fill={MORADO} /></>}
        </>)}
        <Rueda quieta={quieta} segundos={45} style={dentro(CX, OJO, 23)}><Svg width={46 * u} height={46 * u} viewBox="0 0 46 46"><Circle cx={23} cy={23} r={23} fill="#4A4A8C" />{iris({ lado: 46, fibras: 64, pupila: 0.42, semilla: 11, claro: "#BDE4F6", oscuro: "#F0B4E8" }).map((x, i) => <Path key={i} d={x.d} stroke={x.color} strokeWidth={1.3} strokeLinecap="round" fill="none" />)}</Svg></Rueda>
        <Mueve quieta={quieta} segundos={3} escala={1.1} style={dentro(CX, OJO, 11.5)}><View style={{ flex: 1, borderRadius: 99, backgroundColor: TINTA }} /></Mueve>
        {capa(<><Ellipse cx={CX - 8} cy={OJO - 9} rx={6} ry={4.800} fill="#fff" /><Circle cx={CX + 8} cy={OJO + 8} r={2.4} fill="#fff" opacity={0.85} />{n === 0 && <><Path d={`${parpado}Z`} fill="#8FA9DC" /><Path d={`M${CX - r} ${OJO}H${CX + r}`} stroke="#4A2F63" strokeWidth={3.500} strokeLinecap="round" /></>}</>)}
        {!!n && !quieta && <Parpadeo segundos={4.4} style={StyleSheet.absoluteFill}>{capa(<><Circle cx={CX} cy={OJO} r={r + 1} fill="#8E9CDA" /><Path d={`M${CX - r + 3} ${OJO + 6}Q${CX} ${OJO + 24} ${CX + r - 3} ${OJO + 6}`} stroke="#4A2F63" strokeWidth={4} strokeLinecap="round" fill="none" /></>)}</Parpadeo>}
        {capa(<>{tonos}
          {n >= 2 && <><Path d={`M${CX - h * 0.86} 78Q${CX} 46 ${CX + h * 0.86} 78`} stroke="#fff" strokeWidth={5} strokeLinecap="round" fill="none" /><Path d={`M${CX + h * 0.86} 78q12 2 16 14M${CX + h * 0.86} 78q14-6 22 2`} stroke="#fff" strokeWidth={3} strokeLinecap="round" fill="none" />{bola(CX - 21, 64.500, 6.500, "#8FD0EA")}{bola(CX, 62, 7.500, "#C9B8F2")}{bola(CX + 21, 64.500, 6.500, "#C86FBE")}{bola(CX + h * 0.86 + 16, 94, 4.500, "#8FD0EA")}{bola(CX + h * 0.86 + 23, 81, 4.500, "#C86FBE")}</>}
          {fuerte && <><Circle cx={CX} cy={OJO} r={r + 3} fill="none" stroke="#17394A" strokeWidth={7} /><Circle cx={CX} cy={OJO} r={r + 3} fill="none" stroke="#A9DDF2" strokeWidth={2} strokeDasharray="1.500 7.700" /><Path d={`M${CX - r - 6} ${OJO}H${CX - h * 1.06}M${CX + r + 6} ${OJO}H${CX + h * 1.06}`} stroke="#17394A" strokeWidth={5} /><Path d={`M${CX + 26} ${OJO - 27}l9-9`} stroke="#17394A" strokeWidth={7} strokeLinecap="round" /></>}
          {n === 5 && !busto && <><Path d="M8 24H232" stroke="#EAF3F8" strokeWidth={7} strokeLinecap="round" /><Path d="M8 26.500H232" stroke="#A9BCCB" strokeWidth={2} />{bola(19, 24, 18, "#72246C")}{bola(221, 24, 18, "#34657F")}{bola(41, 24, 9, "#C86FBE")}{bola(199, 24, 9, "#8FD0EA")}</>}
          {n !== 2 && !busto && BRAZOS[n]!.map(brazo)}
          {n === 2 && !busto && BRAZOS[n]!.map(([, , m], i) => <Circle key={i} cx={CX + m[0]} cy={m[1]} r={12} fill="#B2A9EC" />)}</>)}
      </Mueve>
    </View>
  );
}

/** Auge asomada por detrás de un cuadro: se coloca justo encima de su borde y las manos lo agarran. */
export function MascotaAsomada({ nivel, lado }: { nivel: number; lado: number }) {
  const u = lado / 240, ARRIBA = 26, CORTE = 176, x = nivel >= 3 ? 70 : 60, ancho = 172 * u, alto = (CORTE - ARRIBA) * u;
  return (
    <View pointerEvents="none" style={{ width: ancho, height: alto }}>
      <View style={{ width: ancho, height: alto, overflow: "hidden" }}><Vaiven segundos={2.2} y={10 * u} style={{ position: "absolute", left: (ancho - lado) / 2, top: -(ARRIBA + 14) * u }}><Mascota nivel={nivel} lado={lado} busto /></Vaiven></View>
      <Svg width={ancho} height={60 * u} viewBox="-86 -46 172 60" style={{ position: "absolute", left: 0, bottom: -14 * u }} accessible={false}>
        {[-x, x].map((m) => <G key={m}><Path d={`M${m * 0.68} -34L${m} -4`} stroke={BRAZO} strokeWidth={13} strokeLinecap="round" />{[-9, 0, 9].map((d) => <Path key={d} d={`M${m + d} -5V${d ? 5 : 7}`} stroke="#B2A9EC" strokeWidth={10.5} strokeLinecap="round" />)}<Path d={`M${m - 4.500} 0V8M${m + 4.500} 0V8`} stroke="#6D62B0" strokeOpacity={0.55} strokeWidth={1.6} strokeLinecap="round" /></G>)}</Svg>
    </View>
  );
}
