import { NextResponse } from 'next/server';
import { hasValidEditorOrigin } from '@/lib/editor-public-guard';
import { clearVideoSessionCookie, comparePassword, createVideoSessionCookie, isVideoAdminConfigured, isVideoSessionValid } from '@/lib/video-auth';
import { cloudinaryEnv } from '@/lib/cloudinary';
import { isStoreConfigured } from '@/lib/video-store';

export const runtime = 'nodejs';
const attempts = new Map<string, { n: number; reset: number }>();

export async function GET(request: Request) {
  return NextResponse.json({
    adminConfigured: isVideoAdminConfigured(),
    cloudinaryConfigured: cloudinaryEnv().ok,
    databaseConfigured: isStoreConfigured(),
    authenticated: isVideoSessionValid(request.headers.get('cookie')),
  });
}

export async function POST(request: Request) {
  if (!hasValidEditorOrigin(request)) return NextResponse.json({ error: 'Origem não permitida.' }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; password?: string };
  if (body.action === 'logout') {
    const res = NextResponse.json({ ok: true });
    res.headers.append('Set-Cookie', clearVideoSessionCookie());
    return res;
  }
  if (!isVideoAdminConfigured()) return NextResponse.json({ error: 'Painel não configurado: defina VIDEO_ADMIN_PASSWORD e VIDEO_ADMIN_SECRET.' }, { status: 503 });
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const cur = attempts.get(ip);
  if (cur && cur.reset > now && cur.n >= 8) return NextResponse.json({ error: 'Muitas tentativas. Aguarde alguns minutos.' }, { status: 429 });
  if (!comparePassword(String(body.password || ''))) {
    attempts.set(ip, cur && cur.reset > now ? { n: cur.n + 1, reset: cur.reset } : { n: 1, reset: now + 10 * 60_000 });
    return NextResponse.json({ error: 'Senha incorreta.' }, { status: 401 });
  }
  attempts.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.headers.append('Set-Cookie', createVideoSessionCookie());
  return res;
}
