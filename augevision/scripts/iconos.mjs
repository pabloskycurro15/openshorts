// Genera los iconos a partir del símbolo oficial (packages/core/marca/simbolo.png), sin alterarlo:
// solo se centra y se escala sobre blanco. Repetir si se sustituye por el original vectorial.
import sharp from "sharp";
const simbolo = "packages/core/marca/simbolo.png", logo = "packages/core/marca/logo.png", blanco = "#FFFFFF";
const sobre = async (origen, lado, ancho, f, fondo = blanco) => {
  const input = await sharp(origen).resize({ width: Math.round(lado * ancho), kernel: "lanczos3" }).toBuffer();
  await sharp({ create: { width: lado, height: lado, channels: 4, background: fondo } }).composite([{ input }]).flatten({ background: blanco }).png({ compressionLevel: 9 }).toFile(f);
};
// Android exige que el icono de aviso sea una silueta blanca sobre transparente.
const silueta = async (lado, f) => {
  const { data, info } = await sharp(simbolo).resize({ width: Math.round(lado * 0.92) }).greyscale().negate().normalise().toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4, 255);
  for (let i = 0; i < info.width * info.height; i++) rgba[i * 4 + 3] = data[i * info.channels];
  const input = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  await sharp({ create: { width: lado, height: lado, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input }]).png({ compressionLevel: 9 }).toFile(f);
};
const pro = "apps/profesionales/public/iconos/", pac = "apps/pacientes/assets/";
await Promise.all([sobre(simbolo, 192, 0.74, `${pro}icono-192.png`), sobre(simbolo, 512, 0.74, `${pro}icono-512.png`), sobre(simbolo, 512, 0.6, `${pro}adaptable-512.png`), sobre(simbolo, 180, 0.74, `${pro}apple-180.png`),
  sobre(simbolo, 1024, 0.72, `${pac}icono.png`), sobre(simbolo, 1024, 0.5, `${pac}icono-android.png`), sobre(logo, 800, 0.96, `${pac}arranque.png`), silueta(96, `${pac}aviso.png`)]);
