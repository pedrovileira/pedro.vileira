import type { MetadataRoute } from 'next';
import { siteConfig } from '@/config/site';
import { getPublishedProjects } from '@/lib/drive-projects';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
 const projects = await getPublishedProjects();
 return ['', '/work', '/about', '/contact', '/quote', ...projects.map((p) => `/work/${p.slug}`)].map((r) => ({ url: `${siteConfig.url}${r}`, lastModified: new Date() }));
}
