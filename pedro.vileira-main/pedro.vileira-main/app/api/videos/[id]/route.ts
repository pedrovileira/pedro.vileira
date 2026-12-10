import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { hasValidEditorOrigin } from '@/lib/editor-public-guard';
import { isVideoSessionValid } from '@/lib/video-auth';
import { destroyCloudinaryVideo } from '@/lib/cloudinary';
import { deleteVideoRecord, getVideo, saveVideo, setSlot } from '@/lib/video-store';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string }> };
const refresh = () => { revalidateTag('videos'); revalidatePath('/work/personal-work'); };
const guard = (r: Request) => (!hasValidEditorOrigin(r) ? NextResponse.json({ error: 'Origem não permitida.' }, { status: 403 }) : !isVideoSessionValid(r.headers.get('cookie')) ? NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 }) : null);

/** Renomear e/ou escolher a posição (1–5) do Film Work. */
export async function PATCH(request: Request, { params }: Ctx) {
  const denied = guard(request); if (denied) return denied;
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { title?: string; slot?: number | null };
  try {
    let rec = await getVideo(id);
    if (!rec) return NextResponse.json({ error: 'Vídeo não encontrado.' }, { status: 404 });
    if (typeof body.title === 'string') rec = await saveVideo({ ...rec, title: body.title.slice(0, 120) });
    if ('slot' in body) {
      if (body.slot !== null && !(Number.isInteger(body.slot) && body.slot! >= 1 && body.slot! <= 5)) return NextResponse.json({ error: 'Posição inválida (1 a 5).' }, { status: 400 });
      rec = await setSlot(id, body.slot ?? null);
    }
    refresh();
    return NextResponse.json({ video: rec });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Falha ao atualizar.' }, { status: 500 }); }
}

/** Apaga no Cloudinary primeiro; o registro só some se o arquivo foi realmente removido. */
export async function DELETE(request: Request, { params }: Ctx) {
  const denied = guard(request); if (denied) return denied;
  const { id } = await params;
  try {
    const rec = await getVideo(id);
    if (!rec) return NextResponse.json({ ok: true });
    await destroyCloudinaryVideo(rec.publicId);
    await deleteVideoRecord(id);
    refresh();
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Falha ao apagar.' }, { status: 500 }); }
}
