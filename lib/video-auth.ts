import { createHmac, timingSafeEqual } from 'node:crypto';

// SOMENTE SERVIDOR. Sessão do painel de vídeos (cookie HttpOnly assinado), independente do Image Lab.
const COOKIE = 'pv_video_session';
const DURATION = 60 * 60 * 12;
const secret = () => process.env.VIDEO_ADMIN_SECRET || '';
const sign = (v: string) => createHmac('sha256', secret()).update(v).digest('hex');

export const isVideoAdminConfigured = () => Boolean(process.env.VIDEO_ADMIN_PASSWORD && secret());

export function isVideoSessionValid(cookieHeader: string | null) {
  if (!isVideoAdminConfigured() || !cookieHeader) return false;
  const part = cookieHeader.split(';').map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`));
  if (!part) return false;
  const [exp, sig] = decodeURIComponent(part.slice(COOKIE.length + 1)).split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) <= Math.floor(Date.now() / 1000)) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createVideoSessionCookie() {
  const exp = String(Math.floor(Date.now() / 1000) + DURATION);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(`${exp}.${sign(exp)}`)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DURATION}${secure}`;
}
export const clearVideoSessionCookie = () => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

export function comparePassword(candidate: string) {
  const expected = process.env.VIDEO_ADMIN_PASSWORD || '';
  const a = Buffer.from(candidate), b = Buffer.from(expected);
  return Boolean(expected) && a.length === b.length && timingSafeEqual(a, b);
}
