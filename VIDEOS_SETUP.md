# Vídeos — upload permanente (Cloudinary + Upstash Redis)

Painel: `https://pedrovileira.com/admin/videos` (protegido por senha, fora do Google).

## Como funciona
1. O navegador pede ao servidor uma **assinatura** (`/api/videos/sign`). A API Secret fica só no servidor.
2. O navegador envia o arquivo **direto ao Cloudinary**, em pedaços de 20 MB, com progresso real e retomada do ponto onde parou. O arquivo não passa pela Vercel (sem limite de 4,5 MB).
3. Ao terminar, `/api/videos` pergunta ao Cloudinary se o vídeo existe e grava o registro no Upstash Redis (e o relê). Só então o painel mostra "CONCLUÍDO".
4. O Cloudinary gera em segundo plano um MP4 H.264 (toca em qualquer celular/desktop, inclusive MOV de iPhone) e a miniatura.
5. No Film Work, o vídeo escolhido na posição 1–5 substitui o arquivo estático. Sem vídeo enviado, o comportamento antigo (placeholder / `/public/videos/film-work`) continua igual.

## Variáveis de ambiente (Vercel → Settings → Environment Variables)
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `KV_REST_API_URL`, `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`), `VIDEO_ADMIN_PASSWORD`, `VIDEO_ADMIN_SECRET` (aleatório, 32+ caracteres). Opcional: `VIDEO_MAX_MB`.
Depois de cadastrar, faça um **Redeploy**.
