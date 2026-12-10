import { CHUNK_SIZE, type VideoRecord } from '@/lib/video-config';

// NAVEGADOR. Envia o arquivo direto ao Cloudinary em pedaços (chunked/resumable), com progresso real.
type Signed = { id: string; cloudName: string; apiKey: string; params: Record<string, string | number>; signature: string };

export class VideoUpload {
  private signed: Signed | null = null;
  private signedAt = 0;
  private uploadId = '';
  private offset = 0;           // bytes já confirmados pelo Cloudinary (permite retomar do ponto onde parou)
  private xhr: XMLHttpRequest | null = null;
  private cancelled = false;
  constructor(readonly file: File, private onProgress: (pct: number) => void, private onPhase: (phase: 'sending' | 'confirming') => void) {}

  cancel() { this.cancelled = true; this.xhr?.abort(); }

  private async sign() {
    const res = await fetch('/api/videos/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: this.file.name, size: this.file.size, type: this.file.type }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Não foi possível iniciar o envio.');
    this.signed = data; this.signedAt = Date.now(); this.offset = 0;
    this.uploadId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  private sendChunk(start: number, end: number, total: number, chunked: boolean) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const s = this.signed!;
      const form = new FormData();
      form.append('file', this.file.slice(start, end), this.file.name);
      form.append('api_key', s.apiKey);
      form.append('signature', s.signature);
      for (const [k, v] of Object.entries(s.params)) form.append(k, String(v));
      const xhr = new XMLHttpRequest();
      this.xhr = xhr;
      xhr.open('POST', `https://api.cloudinary.com/v1_1/${s.cloudName}/video/upload`);
      if (chunked) { xhr.setRequestHeader('X-Unique-Upload-Id', this.uploadId); xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${total}`); }
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) this.onProgress(Math.min(99, Math.round(((start + e.loaded) / total) * 100))); };
      xhr.onload = () => {
        let body: Record<string, unknown> = {};
        try { body = JSON.parse(xhr.responseText); } catch { /* resposta sem JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(Object.assign(new Error((body.error as { message?: string })?.message || `Falha no envio (${xhr.status}).`), { status: xhr.status }));
      };
      xhr.onerror = () => reject(Object.assign(new Error('Conexão interrompida durante o envio.'), { status: 0 }));
      xhr.onabort = () => reject(new Error('Envio cancelado.'));
      xhr.send(form);
    });
  }

  /** Envia (ou retoma) o arquivo e só devolve depois que o Cloudinary respondeu com o vídeo final. */
  async run(): Promise<void> {
    this.cancelled = false;
    this.onPhase('sending');
    // Assinatura vale 1 h: se passou de 45 min, recomeça com uma nova.
    if (!this.signed || Date.now() - this.signedAt > 45 * 60_000) await this.sign();
    const total = this.file.size;
    const chunked = total > CHUNK_SIZE;
    let last: Record<string, unknown> | null = null;
    while (this.offset < total) {
      if (this.cancelled) throw new Error('Envio cancelado.');
      const start = this.offset, end = Math.min(start + CHUNK_SIZE, total);
      let attempt = 0;
      for (;;) {
        try { last = await this.sendChunk(start, end, total, chunked); break; }
        catch (e) {
          const status = (e as { status?: number }).status;
          if (this.cancelled || (status && status >= 400 && status < 500 && status !== 408 && status !== 429) || ++attempt >= 3) throw e;
          await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); // tenta de novo o MESMO pedaço
        }
      }
      this.offset = end;
    }
    if (!last || !last.public_id) throw new Error('O armazenamento não confirmou o envio. Tente novamente.');
    this.onProgress(100);
  }

  /** Passo final: o servidor confere no Cloudinary e grava no banco. Só depois disto o upload está concluído. */
  async finalize(slot: number | null): Promise<VideoRecord> {
    this.onPhase('confirming');
    const res = await fetch('/api/videos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: this.signed!.id, originalName: this.file.name, slot }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Não foi possível registrar o vídeo.');
    return data.video as VideoRecord;
  }
}
