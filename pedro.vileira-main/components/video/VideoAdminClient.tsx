'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import '@/styles/video-admin.css';
import { VideoUpload } from '@/lib/video-upload';
import { FILM_WORK_SLOTS, VIDEO_EXTENSIONS, formatBytes, originalUrl, playbackUrl, posterUrl, type VideoRecord } from '@/lib/video-config';
import { AdaptiveVideo } from '@/components/video/AdaptiveVideo';

type Status = { adminConfigured: boolean; cloudinaryConfigured: boolean; databaseConfigured: boolean; authenticated: boolean };
type Job = { key: string; up: VideoUpload; name: string; size: number; slot: number | null; state: 'queued' | 'sending' | 'confirming' | 'done' | 'error'; pct: number; error?: string; sent: boolean };

const okExt = (n: string) => (VIDEO_EXTENSIONS as readonly string[]).includes(n.split('.').pop()?.toLowerCase() || '');
const LABEL: Record<Job['state'], string> = { queued: 'NA FILA', sending: 'ENVIANDO', confirming: 'CONFIRMANDO', done: 'CONCLUÍDO', error: 'ERRO' };

export function VideoAdminClient() {
  const [status, setStatus] = useState<Status | null>(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [slot, setSlot] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const jobsRef = useRef<Job[]>([]); // fonte da verdade da fila (atualizada de forma síncrona); `jobs` só espelha para a tela

  const patchJob = useCallback((key: string, p: Partial<Job>) => { jobsRef.current = jobsRef.current.map((x) => (x.key === key ? { ...x, ...p } : x)); setJobs(jobsRef.current); }, []);
  const loadVideos = useCallback(async () => {
    const res = await fetch('/api/videos', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setVideos(data.videos); else setMessage(data.error || 'Não foi possível carregar a lista.');
  }, []);

  useEffect(() => { fetch('/api/videos/auth').then((r) => r.json()).then((s: Status) => { setStatus(s); if (s.authenticated) loadVideos(); }).catch(() => setMessage('Não foi possível verificar o servidor.')); }, [loadVideos]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setLoginError('');
    const res = await fetch('/api/videos/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setLoginError(data.error || 'Não foi possível entrar.'); return; }
    setPassword(''); setStatus((s) => (s ? { ...s, authenticated: true } : s)); loadVideos();
  };
  const logout = async () => { await fetch('/api/videos/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) }); setStatus((s) => (s ? { ...s, authenticated: false } : s)); };

  // Fila sequencial: um vídeo por vez. Retomar = chamar run() de novo na mesma instância (continua do último pedaço confirmado).
  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const job = jobsRef.current.find((j) => j.state === 'queued');
        if (!job) break;
        try {
          patchJob(job.key, { state: 'sending', error: undefined });
          if (!job.sent) { await job.up.run(); patchJob(job.key, { sent: true }); }
          patchJob(job.key, { state: 'confirming', pct: 100 });
          await job.up.finalize(job.slot);
          patchJob(job.key, { state: 'done', pct: 100 });
          await loadVideos();
        } catch (e) { patchJob(job.key, { state: 'error', error: e instanceof Error ? e.message : 'Falha no envio.' }); }
      }
    } finally { busy.current = false; }
  }, [loadVideos, patchJob]);

  const add = (files: FileList | File[]) => {
    const list = Array.from(files);
    const bad = list.filter((f) => !okExt(f.name));
    setMessage(bad.length ? `Ignorado (apenas MP4 e MOV): ${bad.map((f) => f.name).join(', ')}` : '');
    const next: Job[] = list.filter((f) => okExt(f.name)).map((f, i) => {
      const key = `${Date.now()}-${i}-${f.name}`;
      const up = new VideoUpload(f, (pct) => patchJob(key, { pct }), () => undefined);
      return { key, up, name: f.name, size: f.size, slot: list.length === 1 ? slot : null, state: 'queued', pct: 0, sent: false };
    });
    if (!next.length) return;
    jobsRef.current = [...jobsRef.current, ...next];
    setJobs(jobsRef.current);
    pump();
  };

  const retry = (key: string) => { patchJob(key, { state: 'queued', error: undefined }); pump(); };
  const dismiss = (key: string) => { jobsRef.current.find((j) => j.key === key)?.up.cancel(); jobsRef.current = jobsRef.current.filter((j) => j.key !== key); setJobs(jobsRef.current); };

  const changeSlot = async (v: VideoRecord, value: string) => {
    const res = await fetch(`/api/videos/${v.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slot: value ? Number(value) : null }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? '' : data.error || 'Não foi possível salvar a posição.'); loadVideos();
  };
  const remove = async (v: VideoRecord) => {
    if (!window.confirm(`Apagar "${v.title}" definitivamente? O arquivo será removido do Cloudinary.`)) return;
    const res = await fetch(`/api/videos/${v.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? '' : data.error || 'Não foi possível apagar.'); loadVideos();
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setMessage('Link copiado.'); } catch { setMessage(text); } };

  if (!status) return <main className="va"><h1>Vídeos</h1><p className="va__lead">{message || 'Carregando…'}</p></main>;

  const missing = [!status.adminConfigured && 'VIDEO_ADMIN_PASSWORD / VIDEO_ADMIN_SECRET', !status.cloudinaryConfigured && 'CLOUDINARY_*', !status.databaseConfigured && 'banco (KV_REST_API_* ou UPSTASH_REDIS_REST_*)'].filter(Boolean);

  return (
    <main className="va">
      <h1>Vídeos</h1>
      <p className="va__lead">Envie MP4 ou MOV direto para o Cloudinary. Eles ficam salvos de forma permanente e não dependem do deploy.</p>
      <ul className="va__status" aria-label="Estado do servidor">
        <li className={status.cloudinaryConfigured ? 'is-ok' : ''}>Cloudinary: {status.cloudinaryConfigured ? 'ok' : 'faltando'}</li>
        <li className={status.databaseConfigured ? 'is-ok' : ''}>Banco: {status.databaseConfigured ? 'ok' : 'faltando'}</li>
        <li className={status.adminConfigured ? 'is-ok' : ''}>Acesso: {status.adminConfigured ? 'ok' : 'faltando'}</li>
      </ul>
      {missing.length > 0 && <p className="va__err" role="alert">Configure na Vercel: {missing.join(' · ')}</p>}

      {!status.authenticated ? (
        <form className="va__login" onSubmit={login}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Senha do painel" autoComplete="current-password" aria-label="Senha do painel" />
          <button className="va__btn" type="submit" disabled={!password || !status.adminConfigured}>Entrar</button>
          {loginError && <p className="va__err" role="alert" style={{ flexBasis: '100%' }}>{loginError}</p>}
        </form>
      ) : (
        <>
          <div className="va__row" style={{ marginBottom: '1rem' }}>
            <label className="va__hint" htmlFor="va-slot">Posição no Film Work (ao enviar 1 vídeo):</label>
            <select id="va-slot" value={slot ?? ''} onChange={(e) => setSlot(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Nenhuma (só guardar)</option>
              {FILM_WORK_SLOTS.map((n) => <option key={n} value={n}>Vídeo {String(n).padStart(2, '0')}</option>)}
            </select>
            <button className="va__btn va__btn--small" type="button" onClick={logout} style={{ marginLeft: 'auto' }}>Sair</button>
          </div>

          <div role="button" tabIndex={0} className={`va__drop${dragging ? ' is-dragging' : ''}`} onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}>
            <strong>Arraste os vídeos aqui ou clique para escolher</strong>
            <span>MP4 ou MOV · envio em pedaços, com retomada automática em caso de queda</span>
            <input ref={input} type="file" hidden multiple accept=".mp4,.mov,video/mp4,video/quicktime" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ''; }} />
          </div>
          {message && <p className="va__msg" role="status" style={{ marginTop: '.75rem' }}>{message}</p>}

          {jobs.length > 0 && (
            <ul className="va__queue">
              {jobs.map((j) => (
                <li key={j.key} className={`va__job${j.state === 'done' ? ' is-done' : ''}${j.state === 'error' ? ' is-error' : ''}`}>
                  <div className="va__job-head"><span>{j.name} · {formatBytes(j.size)}</span><span>{LABEL[j.state]}{j.state === 'sending' ? ` ${j.pct}%` : ''}</span></div>
                  <div className="va__bar" role="progressbar" aria-valuenow={j.pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${j.pct}%` }} /></div>
                  {j.error && <p className="va__err" role="alert">{j.error}</p>}
                  <div className="va__job-actions">
                    {j.state === 'error' && <button className="va__btn va__btn--small" type="button" onClick={() => retry(j.key)}>Tentar novamente</button>}
                    {(j.state === 'error' || j.state === 'done' || j.state === 'queued') && <button className="va__btn va__btn--small" type="button" onClick={() => dismiss(j.key)}>{j.state === 'done' ? 'Fechar' : 'Remover'}</button>}
                    {j.state === 'sending' && <button className="va__btn va__btn--small" type="button" onClick={() => { j.up.cancel(); }}>Cancelar</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="va__section"><span>Biblioteca</span><span>{videos.length} vídeo(s)</span></div>
          {videos.length === 0 ? <p className="va__hint" style={{ marginTop: '1rem' }}>Nenhum vídeo salvo ainda.</p> : (
            <div className="va__grid">
              {videos.map((v) => (
                <article key={v.id} className="va__card">
                  <div className="va__thumb">
                    {playing === v.id
                      ? <AdaptiveVideo sources={[playbackUrl(v), originalUrl(v)]} poster={posterUrl(v)} controls autoPlay playsInline preload="metadata" />
                      : <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={posterUrl(v, 640)} alt={`Miniatura de ${v.title}`} loading="lazy" /><button className="va__play" type="button" aria-label={`Reproduzir ${v.title}`} onClick={() => setPlaying(v.id)}>▶</button></>}
                  </div>
                  <strong style={{ fontWeight: 500 }}>{v.title}</strong>
                  <span className="va__meta">{v.format.toUpperCase()} · {formatBytes(v.bytes)} · {Math.round(v.duration)}s · {v.width}×{v.height}</span>
                  <div className="va__row">
                    <select aria-label="Posição no Film Work" value={v.slot ?? ''} onChange={(e) => changeSlot(v, e.target.value)}>
                      <option value="">Sem posição</option>
                      {FILM_WORK_SLOTS.map((n) => <option key={n} value={n}>Film Work {String(n).padStart(2, '0')}</option>)}
                    </select>
                    <button className="va__btn va__btn--small" type="button" onClick={() => copy(originalUrl(v))}>Copiar link</button>
                    <button className="va__btn va__btn--small" type="button" onClick={() => remove(v)}>Apagar</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
