import { useImperativeHandle, useMemo, useRef } from "react";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import type { Datos } from "./cuadro";

// Turnstile solo funciona dentro de una página web: se le da una mínima con el dominio que tiene autorizado.
const ORIGEN = process.env.EXPO_PUBLIC_ORIGEN_CAPTCHA ?? "";
const pagina = (clave: string) => `<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body><div id="c"></div><script>
const di=(t,f)=>window.ReactNativeWebView.postMessage(JSON.stringify({t,f}));
function listo(){turnstile.render("#c",{sitekey:${JSON.stringify(clave)},language:"es",theme:"light",size:"flexible",appearance:"interaction-only",callback:f=>di("llega",f),"expired-callback":()=>di("llega",""),"error-callback":()=>{di("falla");return true},"before-interactive-callback":()=>di("interviene")})}
</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=listo" onerror="di('falla')"></script></body></html>`;

/** Cloudflare Turnstile en iOS y Android. Sin probar todavía en un móvil real. */
export function Cuadro({ ref, clave, visible, llega, falla, interviene }: Datos) {
  const web = useRef<WebView<object>>(null), fuente = useMemo(() => ({ html: pagina(clave), baseUrl: ORIGEN }), [clave]);
  useImperativeHandle(ref, () => ({ renovar: () => web.current?.injectJavaScript("window.turnstile?turnstile.reset():location.reload();true;") }), []);
  const recibir = (e: WebViewMessageEvent) => {
    let m: { t?: string; f?: unknown };
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.t === "llega") llega(typeof m.f === "string" ? m.f : ""); else if (m.t === "falla") falla(); else if (m.t === "interviene") interviene();
  };
  return <WebView<object> ref={web} source={fuente} originWhitelist={["https://*", "about:*"]} onMessage={recibir} onError={falla} scrollEnabled={false} style={{ height: visible ? 72 : 1, backgroundColor: "transparent" }} />;
}
