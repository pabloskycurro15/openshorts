import { VERSION_PRIVACIDAD } from "@augevision/core";
import { Aviso, Pantalla, T } from "@/ui/base";
// Texto de trabajo: la clínica y su asesoría deben completarlo y aprobarlo antes de publicar.
const TEXTO: [string, string][] = [
  ["Quién trata tus datos", "La clínica Augevisión. Aquí deben figurar su razón social, NIF, dirección, contacto y, si corresponde, su delegado de protección de datos."],
  ["Qué datos guardamos", "Tu nombre, apellidos, correo y número de paciente; los ejercicios que te asigna la clínica y cuándo los completas; las respuestas a los cuestionarios de signos que envíes; tus citas con la clínica, si tienes alguna; y tus preferencias en la app, como la hora del recordatorio. Son datos de salud y tienen protección especial."],
  ["Para qué", "Para que puedas seguir tu terapia visual y los profesionales que te atienden puedan acompañarte y darte cita. No se usan para publicidad ni se venden."],
  ["Quién los ve", "Los profesionales de la clínica que te atienden y administración. Las citas las ve todo el equipo. Los proveedores técnicos que alojan la plataforma actúan por encargo de la clínica y con contrato."],
  ["Cuánto tiempo", "Mientras uses la app y, después, bloqueados durante el plazo que exige la normativa sanitaria."],
  ["Tus derechos", "Puedes acceder a tus datos, corregirlos, eliminarlos, limitar su uso, llevártelos u oponerte desde Perfil, en Privacidad. También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es)."],
  ["Menores", "Si la cuenta es de un menor, debe crearla y supervisarla su madre, padre o tutor legal. Una cuenta puede llevar a varias personas a tu cargo: cada una tiene su propia ficha y puedes pedir que se borre solo la suya."]];
export default function AvisoPrivacidad() {
  return <Pantalla arriba={false}><T t="titulo">Cómo cuidamos tus datos</T>{VERSION_PRIVACIDAD.startsWith("borrador") && <Aviso>Texto en borrador, pendiente de aprobación por la clínica.</Aviso>}{TEXTO.map(([t, x]) => <T key={t}><T t="seccion">{t}{"\n"}</T>{x}</T>)}</Pantalla>;
}
