import { VideoRecord } from '@/lib/video-config';

// SOMENTE SERVIDOR. Banco persistente: Upstash Redis (REST), sem dependências extras.
// Aceita os nomes de variável criados pela integração da Vercel (KV_REST_API_*) ou pelo Upstash (UPSTASH_REDIS_REST_*).
const URL_ = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const KEY = 'pv:videos';

export const isStoreConfigured = () => Boolean(URL_() && TOKEN());

async function redis<T = unknown>(command: (string | number)[]): Promise<T> {
  const res = await fetch(URL_(), { method: 'POST', headers: { Authorization: `Bearer ${TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || data.error) throw new Error(data.error || `Banco respondeu ${res.status}.`);
  return data.result as T;
}

export async function listVideos(): Promise<VideoRecord[]> {
  if (!isStoreConfigured()) return [];
  const raw = await redis<string[]>(['HVALS', KEY]);
  return (raw || []).map((s) => JSON.parse(s) as VideoRecord).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getVideo(id: string): Promise<VideoRecord | null> {
  const raw = await redis<string | null>(['HGET', KEY, id]);
  return raw ? (JSON.parse(raw) as VideoRecord) : null;
}

/** Grava e RELÊ o registro: só devolve sucesso se o banco realmente o contém. */
export async function saveVideo(record: VideoRecord): Promise<VideoRecord> {
  await redis(['HSET', KEY, record.id, JSON.stringify(record)]);
  const check = await getVideo(record.id);
  if (!check) throw new Error('O registro não foi persistido no banco.');
  return check;
}

export async function deleteVideoRecord(id: string) { await redis(['HDEL', KEY, id]); }

/** Um slot do Film Work só pode pertencer a um vídeo. */
export async function setSlot(id: string, slot: number | null): Promise<VideoRecord> {
  const rec = await getVideo(id);
  if (!rec) throw new Error('Vídeo não encontrado.');
  if (slot !== null) for (const other of await listVideos()) if (other.slot === slot && other.id !== id) await saveVideo({ ...other, slot: null });
  return saveVideo({ ...rec, slot });
}

/** Leitura para as páginas públicas: cacheada (tag "videos") e tolerante a falhas — o site nunca cai por causa do banco. */
export async function listVideosCached(): Promise<VideoRecord[]> {
  if (!isStoreConfigured()) return [];
  try {
    const res = await fetch(URL_(), { method: 'POST', headers: { Authorization: `Bearer ${TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(['HVALS', KEY]), next: { revalidate: 300, tags: ['videos'] } });
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: string[] };
    return (data.result || []).map((s) => JSON.parse(s) as VideoRecord);
  } catch { return []; }
}
