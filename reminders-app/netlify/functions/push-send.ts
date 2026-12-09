/**
 * Función programada (cada minuto), como en Calma: pide a Supabase los avisos
 * que ya tocan (claim_push_jobs, protegido con PUSH_CRON_SECRET) y los envía a
 * los navegadores suscritos. Supabase marca cada aviso como enviado al
 * entregarlo, así nunca sale dos veces. Precisión: hasta ~1 minuto de retraso.
 *
 * No se garantiza la entrega: depende del navegador, del sistema y de que el
 * móvil tenga conexión (en iPhone, solo con la web añadida a la pantalla de inicio).
 */
import type { Config } from '@netlify/functions';
import { sendNotification, setVapidDetails } from 'web-push';
import { rpc } from '../lib/supabase';

interface PushJob {
  endpoint: string;
  p256dh: string;
  auth: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

export default async () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const secret = process.env.PUSH_CRON_SECRET ?? '';
  if (!publicKey || !privateKey || secret.length < 32) {
    console.error('push not configured');
    return;
  }
  setVapidDetails(process.env.VAPID_SUBJECT || process.env.URL || 'https://recordatorios-ia-2.netlify.app', publicKey, privateKey);

  const claimed = await rpc<PushJob[]>('claim_push_jobs', { p_secret: secret, p_limit: 500 }, undefined, 10_000);
  if (!claimed.ok) {
    console.error('claim_push_jobs failed', claimed.status);
    return;
  }
  const jobs = Array.isArray(claimed.data) ? claimed.data : [];

  let sent = 0;
  let gone = 0;
  await Promise.all(
    jobs.map(async (job) => {
      const url = typeof job.url === 'string' && job.url.startsWith('/') ? job.url : '/';
      try {
        await sendNotification(
          { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth } },
          JSON.stringify({ title: job.title, body: job.body, tag: job.tag, url }),
          { TTL: 600, urgency: 'high', timeout: 10_000 },
        );
        sent++;
        await rpc('push_result', { p_secret: secret, p_endpoint: job.endpoint, p_gone: false });
      } catch (e) {
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          gone++;
          await rpc('push_result', { p_secret: secret, p_endpoint: job.endpoint, p_gone: true });
        } else console.error('push failed', status ?? 'network');
      }
    }),
  );

  // Limpieza de avisos viejos una vez por hora.
  if (new Date().getUTCMinutes() === 0) await rpc('push_cleanup', { p_secret: secret });
  if (jobs.length) console.log(`push: ${jobs.length} trabajos, ${sent} enviados, ${gone} dispositivos dados de baja`);
};

export const config: Config = { schedule: '* * * * *' };
