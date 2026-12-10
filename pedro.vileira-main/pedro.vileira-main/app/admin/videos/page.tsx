import type { Metadata } from 'next';
import { VideoAdminClient } from '@/components/video/VideoAdminClient';

export const metadata: Metadata = { title: 'Vídeos', robots: { index: false, follow: false } };
export default function VideoAdminPage() { return <VideoAdminClient />; }
