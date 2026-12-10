// Configuração e URLs de vídeo — SEGURO para uso no navegador (não lê nenhum segredo).
export const VIDEO_FOLDER = 'pv/videos';
export const VIDEO_EXTENSIONS = ['mp4', 'mov'] as const;
export const VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'];
export const CHUNK_SIZE = 20 * 1024 * 1024; // 20 MB (o Cloudinary exige mínimo de 5 MB por pedaço, exceto o último)
export const FILM_WORK_SLOTS = [1, 2, 3, 4, 5] as const;

export type VideoRecord = {
  id: string;            // id interno (também é o final do public_id no Cloudinary)
  publicId: string;      // ex.: pv/videos/ab12cd34
  cloudName: string;
  version: number;
  title: string;
  originalName: string;
  format: string;        // mp4, mov...
  bytes: number;
  duration: number;      // segundos
  width: number;
  height: number;
  slot: number | null;   // posição no Film Work (1–5) ou null
  createdAt: string;     // ISO
};

const BASE = (r: Pick<VideoRecord, 'cloudName'>) => `https://res.cloudinary.com/${r.cloudName}/video/upload`;
const path = (r: VideoRecord) => `v${r.version}/${r.publicId}`;

/** Arquivo original, exatamente como foi enviado (permanente). */
export const originalUrl = (r: VideoRecord) => `${BASE(r)}/${path(r)}.${r.format}`;
/** MP4 H.264 + AAC: toca em qualquer desktop e celular (converte MOV/HEVC do iPhone). */
export const playbackUrl = (r: VideoRecord) => `${BASE(r)}/f_mp4,vc_h264,ac_aac,q_auto/${path(r)}.mp4`;
/** Miniatura JPG (primeiro segundo do vídeo). */
export const posterUrl = (r: VideoRecord, width = 960) => `${BASE(r)}/so_1,w_${width},ar_16:9,c_fill,f_jpg,q_auto/${path(r)}.jpg`;

/** Fontes na ordem de tentativa para o <video>: MP4 convertido primeiro, original como reserva. */
export const videoSources = (r: VideoRecord) => ({ sources: [playbackUrl(r), originalUrl(r)], poster: posterUrl(r) });

export const formatBytes = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
