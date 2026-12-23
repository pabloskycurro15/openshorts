import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Platform } from '../control/platform';

/** Audio en 16 kHz mono (muestras −1…1) → texto. */
export type AsrPipeline = (audio: Float32Array) => Promise<string>;

export const ASR_MODEL = 'onnx-community/whisper-base';
const MAX_SECONDS = 600;

/**
 * Transcribe notas de voz en este mismo equipo (FFmpeg + Whisper): el audio no se manda a ningún
 * servicio de transcripción y no tiene coste. La primera vez descarga el modelo (~80 MB).
 */
export class LocalTranscriber {
  private loading: Promise<AsrPipeline> | null = null;

  constructor(private dataDir: string, private ffmpeg: () => Promise<string | null>, private platform: Platform, private load: () => Promise<AsrPipeline> = () => this.loadWhisper()) {}

  private async loadWhisper(): Promise<AsrPipeline> {
    const t = await import('@huggingface/transformers');
    t.env.cacheDir = path.join(this.dataDir, 'models');
    t.env.allowLocalModels = false;
    const pipe = await t.pipeline('automatic-speech-recognition', ASR_MODEL, { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } });
    return async (audio) => {
      const r = await pipe(audio, { language: 'spanish', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
      return (Array.isArray(r) ? r.map((x) => x.text).join(' ') : r.text).trim();
    };
  }

  async transcribe(audio: Uint8Array): Promise<string> {
    const ffmpeg = await this.ffmpeg();
    if (!ffmpeg) throw new Error('Para entender notas de voz hace falta FFmpeg: instálalo en Archivos y proyectos → Programas');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jarvis-voz-'));
    try {
      const input = path.join(dir, 'nota');
      const output = path.join(dir, 'nota.f32');
      await fs.writeFile(input, audio, { mode: 0o600 });
      const r = await this.platform.run(ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', input, '-t', String(MAX_SECONDS), '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', output], { timeoutMs: 60_000, maxBytes: 20_000 });
      if (r.exitCode !== 0) throw new Error('No he podido leer ese audio');
      const buf = await fs.readFile(output);
      const pcm = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength - (buf.byteLength % 4)));
      if (pcm.length < 1600) return '';
      this.loading ??= this.load().catch((err: unknown) => { this.loading = null; throw new Error(`No se pudo cargar el modelo de voz: ${err instanceof Error ? err.message : String(err)}`); });
      return await (await this.loading)(pcm);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
}
