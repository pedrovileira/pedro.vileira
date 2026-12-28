import { createHash, randomBytes } from 'node:crypto';
import { VIDEO_FOLDER } from '@/lib/video-config';

// SOMENTE SERVIDOR. A API Secret nunca sai daqui.
export function cloudinaryEnv() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
  const apiKey = process.env.CLOUDINARY_API_KEY || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET || '';
  return { cloudName, apiKey, apiSecret, ok: Boolean(cloudName && apiKey && apiSecret) };
}

/** Assinatura Cloudinary: SHA-1 de "k=v&k=v" (chaves em ordem alfabética) + API Secret. */
export function signParams(params: Record<string, string | number>, apiSecret: string) {
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}

export const newVideoId = () => randomBytes(5).toString('hex');

/** Parâmetros assinados do upload. O navegador só consegue enviar EXATAMENTE isto. */
export function buildUploadParams(id: string) {
  const { cloudName, apiKey, apiSecret } = cloudinaryEnv();
  const params: Record<string, string | number> = {
    timestamp: Math.floor(Date.now() / 1000),
    public_id: `${VIDEO_FOLDER}/${id}`,
    overwrite: 'false',
    // Gera em segundo plano o MP4 H.264 otimizado (necessário para MOV e para vídeos grandes).
    eager: 'f_mp4,vc_h264,ac_aac,q_auto',
    eager_async: 'true',
  };
  return { cloudName, apiKey, params, signature: signParams(params, apiSecret) };
}

export type CloudinaryVideo = { public_id: string; version: number; format: string; bytes: number; duration?: number; width: number; height: number; resource_type: string };

/** Pergunta ao Cloudinary se o vídeo realmente existe (confirmação do armazenamento). */
export async function fetchCloudinaryVideo(publicId: string): Promise<CloudinaryVideo | null> {
  const { cloudName, apiKey, apiSecret, ok } = cloudinaryEnv();
  if (!ok) throw new Error('Cloudinary não configurado.');
  const url = `https://api.cloudinary.com/v1_1/${cloudName}/resources/video/upload/${publicId.split('/').map(encodeURIComponent).join('/')}`;
  const res = await fetch(url, { headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` }, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudinary respondeu ${res.status}.`);
  return (await res.json()) as CloudinaryVideo;
}

export async function destroyCloudinaryVideo(publicId: string) {
  const { cloudName, apiKey, apiSecret, ok } = cloudinaryEnv();
  if (!ok) throw new Error('Cloudinary não configurado.');
  const params = { public_id: publicId, timestamp: Math.floor(Date.now() / 1000), invalidate: 'true' };
  const body = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: apiKey, signature: signParams(params, apiSecret) });
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/video/destroy`, { method: 'POST', body, cache: 'no-store' });
  if (!res.ok) throw new Error(`Cloudinary respondeu ${res.status} ao apagar.`);
}
