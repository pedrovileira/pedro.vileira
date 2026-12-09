import { videoSources, type VideoRecord } from '@/lib/video-config';

// Mapa posição (1–5) → fontes de reprodução, usado pelo Film Work.
export type UploadedVideos = Record<number, { sources: string[]; poster: string }>;
export function toSlotMap(videos: VideoRecord[]): UploadedVideos {
  const map: UploadedVideos = {};
  for (const v of videos) if (v.slot) map[v.slot] = videoSources(v);
  return map;
}
