import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { hasValidEditorOrigin } from '@/lib/editor-public-guard';
import { isVideoSessionValid } from '@/lib/video-auth';
import { cloudinaryEnv, fetchCloudinaryVideo } from '@/lib/cloudinary';
import { isStoreConfigured, listVideos, saveVideo, setSlot } from '@/lib/video-store';
import { VIDEO_FOLDER, type VideoRecord } from '@/lib/video-config';

export const runtime = 'nodejs';

export async function GET() {
  try { return NextResponse.json({ videos: await listVideos() }, { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Falha ao listar.' }, { status: 500 }); }
}

/**
 * CONCLUSÃO do upload. Só cria o registro depois que:
 *  1) o Cloudinary confirma (Admin API) que o vídeo existe; e
 *  2) o banco grava e devolve o registro de volta.
 * Os dados do registro vêm do Cloudinary, nunca do navegador.
 */
export async function POST(request: Request) {
  if (!hasValidEditorOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403 });
  if (!isVideoSessionValid(request.headers.get('cookie'))) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });
  if (!cloudinaryEnv().ok || !isStoreConfigured()) return NextResponse.json({ error: 'Servidor sem Cloudinary/banco configurados.' }, { status: 503 });

  const { id, title, originalName, slot } = (await request.json().catch(() => ({}))) as { id?: string; title?: string; originalName?: string; slot?: number | null };
  if (!id || !/^[a-f0-9]{10}$/.test(id)) return NextResponse.json({ error: 'Identificador inválido.' }, { status: 400 });
  const publicId = `${VIDEO_FOLDER}/${id}`;

  try {
    const asset = await fetchCloudinaryVideo(publicId);
    if (!asset) return NextResponse.json({ error: 'O armazenamento ainda não confirmou este vídeo. Tente concluir novamente.' }, { status: 409 });
    const record: VideoRecord = {
      id, publicId, cloudName: cloudinaryEnv().cloudName, version: asset.version, format: asset.format,
      title: (title || originalName || id).replace(/\.[^.]+$/, '').slice(0, 120),
      originalName: (originalName || '').slice(0, 200), bytes: asset.bytes, duration: asset.duration || 0,
      width: asset.width, height: asset.height, slot: null, createdAt: new Date().toISOString(),
    };
    await saveVideo(record);
    const final = slot && slot >= 1 && slot <= 5 ? await setSlot(id, slot) : record;
    revalidateTag('videos');
    revalidatePath('/work/personal-work');
    return NextResponse.json({ video: final });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Falha ao registrar o vídeo.' }, { status: 502 });
  }
}
