import { NextResponse } from 'next/server';
import { hasValidEditorOrigin } from '@/lib/editor-public-guard';
import { isVideoSessionValid } from '@/lib/video-auth';
import { buildUploadParams, cloudinaryEnv, newVideoId } from '@/lib/cloudinary';
import { isStoreConfigured } from '@/lib/video-store';
import { VIDEO_EXTENSIONS, VIDEO_MIME_TYPES } from '@/lib/video-config';

export const runtime = 'nodejs';
// Limite do arquivo (MB). Contas gratuitas do Cloudinary aceitam 100 MB por vídeo; planos pagos, mais.
const maxBytes = () => (Number(process.env.VIDEO_MAX_MB) || 100) * 1024 * 1024;

/** Entrega ao navegador os parâmetros ASSINADOS para enviar direto ao Cloudinary. O arquivo não passa pela Vercel. */
export async function POST(request: Request) {
  if (!hasValidEditorOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403 });
  if (!isVideoSessionValid(request.headers.get('cookie'))) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });
  if (!cloudinaryEnv().ok) return NextResponse.json({ error: 'Cloudinary não configurado no servidor.' }, { status: 503 });
  if (!isStoreConfigured()) return NextResponse.json({ error: 'Banco de dados não configurado no servidor.' }, { status: 503 });

  const { name, size, type } = (await request.json().catch(() => ({}))) as { name?: string; size?: number; type?: string };
  const ext = String(name || '').split('.').pop()?.toLowerCase() || '';
  if (!(VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return NextResponse.json({ error: 'Formato não aceito. Envie MP4 ou MOV.' }, { status: 400 });
  if (type && !VIDEO_MIME_TYPES.includes(type)) return NextResponse.json({ error: 'Tipo de arquivo não aceito. Envie MP4 ou MOV.' }, { status: 400 });
  if (!size || size <= 0) return NextResponse.json({ error: 'Arquivo vazio.' }, { status: 400 });
  if (size > maxBytes()) return NextResponse.json({ error: `Arquivo maior que o limite de ${Math.round(maxBytes() / 1024 / 1024)} MB.` }, { status: 413 });

  const id = newVideoId();
  const { cloudName, apiKey, params, signature } = buildUploadParams(id);
  return NextResponse.json({ id, cloudName, apiKey, params, signature });
}
