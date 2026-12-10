# Integração do portfólio com o PV Drive

## Vercel — projeto pedrovileira.com
Adicione estas variáveis no projeto do portfólio (não no projeto Drive):
- `KV_REST_API_URL` — a mesma URL REST do banco Upstash usado pelo Drive.
- `KV_REST_API_TOKEN` — o mesmo token REST do Upstash usado pelo Drive.
- `DRIVE_REDIS_PREFIX` — `pvdrive:v1`.

Marque-as para Production (e Preview se desejar testar). Não use prefixo `NEXT_PUBLIC_`; as credenciais são lidas somente no servidor. Faça redeploy após salvar.

## Migração inicial
Na primeira abertura autenticada do painel Drive, se o catálogo Redis estiver vazio, o sistema cria os seis projetos legados como publicados. A migração é idempotente e não substitui um catálogo já existente. As mídias locais presentes no ZIP são registradas como URLs públicas do portfólio; novos uploads continuam indo ao Cloudinary.

## Publicação
O portfólio lê somente projetos com status `published`. Projetos em rascunho não aparecem nas páginas públicas. O Film Work continua usando sua apresentação especializada existente em `components/FilmWork.tsx`.
