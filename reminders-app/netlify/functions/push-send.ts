/**
 * Función programada (cada minuto): envía los avisos que ya tocan a todos los
 * navegadores suscritos de la cuenta. Precisión: hasta ~1 minuto de retraso.
 *
 * Para no gastar: primero mira una pista barata en Netlify Blobs con la hora
 * del próximo aviso. Si aún no toca, termina sin despertar la base de datos.
 * Ver netlify/lib/nextFire.ts.
 */
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { getStore } from "@netlify/blobs";
import { sendNotification, setVapidDetails } from "web-push";
import { readMarker, saveNextFire, shouldCheckDatabase } from "../lib/nextFire";

interface DueRow {
  account_id: string;
  notif_id: string;
  title: string;
  body: string;
}

export default async () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return;
  setVapidDetails(
    process.env.VAPID_SUBJECT ||
      process.env.URL ||
      "https://recordatorios-ia-2.netlify.app",
    publicKey,
    privateKey,
  );

  const store = getStore({ name: "push-state", consistency: "strong" });
  const marker = await readMarker(store);
  if (!shouldCheckDatabase(marker, Date.now())) return;

  const pool = getDatabase().pool;
  try {
    await sendDue(pool);
  } finally {
    // Próximo aviso pendiente (los muy atrasados ya no se envían).
    const next = await pool.query(
      `SELECT MIN(fire_at) AS at FROM push_schedule
       WHERE sent_at IS NULL AND fire_at > NOW() - INTERVAL '15 minutes'`,
    );
    const at = next.rows[0]?.at ? new Date(next.rows[0].at) : null;
    await saveNextFire(store, marker, at, new Date());
  }
};

async function sendDue(pool: ReturnType<typeof getDatabase>["pool"]) {
  // Se marcan como enviados antes de enviar: nunca se mandan dos veces.
  const due = await pool.query(
    `UPDATE push_schedule SET sent_at = NOW()
     WHERE (account_id, notif_id) IN (
       SELECT account_id, notif_id FROM push_schedule
       WHERE sent_at IS NULL AND fire_at <= NOW() AND fire_at > NOW() - INTERVAL '15 minutes'
       ORDER BY fire_at LIMIT 500 FOR UPDATE SKIP LOCKED)
     RETURNING account_id, notif_id, title, body`,
  );
  const rows = due.rows as DueRow[];
  if (rows.length === 0) return;

  const accounts = [...new Set(rows.map((r) => String(r.account_id)))];
  const subs = await pool.query(
    "SELECT endpoint, account_id, p256dh, auth FROM push_subscriptions WHERE account_id = ANY($1::uuid[])",
    [accounts],
  );
  const byAccount = new Map<
    string,
    { endpoint: string; keys: { p256dh: string; auth: string } }[]
  >();
  for (const s of subs.rows) {
    const list = byAccount.get(String(s.account_id)) ?? [];
    list.push({
      endpoint: s.endpoint,
      keys: { p256dh: s.p256dh, auth: s.auth },
    });
    byAccount.set(String(s.account_id), list);
  }

  const gone: string[] = [];
  await Promise.all(
    rows.flatMap((n) =>
      (byAccount.get(String(n.account_id)) ?? []).map((sub) =>
        sendNotification(
          sub,
          JSON.stringify({ title: n.title, body: n.body, tag: n.notif_id }),
          { TTL: 600, urgency: "high" },
        ).catch((e: { statusCode?: number }) => {
          if (e?.statusCode === 404 || e?.statusCode === 410)
            gone.push(sub.endpoint);
          else console.error("push failed", e?.statusCode);
        }),
      ),
    ),
  );
  if (gone.length)
    await pool.query(
      "DELETE FROM push_subscriptions WHERE endpoint = ANY($1::text[])",
      [gone],
    );
}

export const config: Config = { schedule: "* * * * *" };
