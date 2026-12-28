// ✏️ PEDRO — TODO O CONTEÚDO DA SEÇÃO "FILM WORK" FICA AQUI (textos, vídeos, funções, ferramentas e créditos).
// 🎬 Vídeos: coloque os arquivos em /public/videos/film-work/ (01.mp4 ... 05.mp4). Enquanto o arquivo não existir,
//    o site mostra um espaço reservado ("placeholder") no lugar — nada quebra.
export type FilmProject = {
  brand: string;        // ✏️ nome da empresa ou marca
  description: string;  // ✏️ breve descrição do projeto
  role: string;         // ✏️ sua função na produção
  tools: string;        // ✏️ ferramentas utilizadas
  credits: string;      // ✏️ créditos do cliente e da produção (use " / " para separar linhas)
  video: string;        // 🎬 caminho do vídeo (.mp4 / .webm), a partir de /public
  poster?: string;      // 🖼️ (opcional) imagem exibida antes do vídeo carregar
};

export const filmWork = {
  // ✏️ Texto de apresentação no topo da seção
  overviewLabel: 'OVERVIEW',
  overview:
    'Sou filmmaker e crio captações e produções audiovisuais para empresas e marcas.',

  // ✏️ Rótulos dos campos (mude se quiser outro idioma)
  labels: { role: 'Role', tools: 'Tools', credits: 'Client Credits' },

  // 🎬 O carrossel usa os mesmos 5 vídeos dos projetos abaixo, na mesma ordem.
  // ⚡ Velocidade do carrossel (segundos para completar uma volta). Maior = mais lento.
  carouselSeconds: 60,

  // ✏️ A ordem aqui é a ordem na página. Projetos 01, 03, 05: texto à esquerda · 02, 04: vídeo à esquerda.
  projects: [
    { brand: 'Alvorada Church', description: 'Cobertura completa da celebração dos 6 anos da igreja.', role: 'Direção, captação e edição', tools: 'Black Magic Camera, DaVinci Resolve, CapCut', credits: 'Produção: Pedro Vileira', video: '/videos/film-work/01.mp4', poster: '/videos/film-work/01.jpg' },
    { brand: 'Colinas Imóveis', description: 'Captação de imoveis de alto padrão', role: 'Captação e edição.', tools: 'Black Magic Camera, DaVinci Resolve', credits: 'Cliente: Colinas Imóveis / Produção: Pedro Vileira', video: '/videos/film-work/02.mp4', poster: '/videos/film-work/02.jpg' },
    { brand: 'Camargo Contabil', description: 'Registro de toda a palestra sobre Reforma Tributaria.', role: 'Direção e edição', tools: 'Black Magic Camera, CapCut', credits: 'Cliente: Leandro Camargo / Produção: Pedro Vileira', video: '/videos/film-work/03.mp4', poster: '/videos/film-work/03.jpg' },
    { brand: 'Felipe Raso', description: 'Gravação de edição da ministração do Pastor e também Designer, Felipe Raso em conferência.', role: 'Captação, edição e color', tools: 'Black Magic Camera, DaVinci Resolve', credits: 'Cliente: Felipe Raso / Produção: Pedro Vileira', video: '/videos/film-work/04.mp4', poster: '/videos/film-work/04.jpg' },
    { brand: 'Alice Conrado', description: 'Captação e produção de conteúdo.', role: 'Direção, captação e edição', tools: 'Black Magic Camera, DaVinci Resolve, After Effects', credits: 'Cliente: Alice Conrado Hair / Produção: Pedro Vileira', video: '/videos/film-work/05.mp4', poster: '/videos/film-work/05.jpg' },
  ] as FilmProject[],
};
