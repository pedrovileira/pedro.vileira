import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublishedProjects } from '@/lib/drive-projects';
import { pad } from '@/data/projects';
import { ChaosText } from '@/components/ContactHeroTitle';
import { ImageReveal } from '@/components/ImageReveal';
import { ProjectGallery } from '@/components/ProjectGallery';
import { TransitionLink } from '@/components/TransitionLink';
import { ClosingCTA } from '@/components/ClosingCTA';
import { FilmWork } from '@/components/FilmWork';

type Props = { params: Promise<{ slug: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const projects = await getPublishedProjects();
  const { slug } = await params;
  const p = projects.find((item) => item.slug === slug);
  return p ? { title: p.title, description: p.shortDescription, openGraph: { images: p.heroImage ? [p.heroImage] : [] } } : {};
}

export default async function ProjectPage({ params }: Props) {
  const projects = await getPublishedProjects();
  const slug = (await params).slug;
  const p = projects.find((item) => item.slug === slug);
  if (!p) notFound();
  const idx = projects.findIndex((x) => x.slug === p.slug);
  const next = projects[(idx + 1) % projects.length];
  return (
    <article>
      <header className="page phead">
        <span className="t-micro">{pad(idx + 1)} / {pad(projects.length)} — {p.category} — {p.year}</span>
        <ChaosText as="h1" lines={p.title.split(' ')} wait fit fitMax={26} fitMaxVh={50} className="t-display" />
      </header>
      {p.slug === 'personal-work' ? <>
        <FilmWork />
        {(p.images.length > 0 || p.videos.length > 0) && <ProjectGallery title={p.title} images={p.images} videos={p.videos} />}
      </> : (
        <>
      {p.heroImage && <div className="grid"><div className="full"><ImageReveal src={p.heroImage} alt={`${p.title} — imagem principal`} ratio="16 / 9" priority /></div></div>}
      <section className="grid pmeta">
        <div className="c-half-l"><h2 className="t-micro">OVERVIEW</h2><p className="t-subtitle">{p.description}</p></div>
        <dl className="c-half-r t-caption">
          <dt className="t-micro">ROLE</dt><dd>{p.services.join(', ')}</dd>
          <dt className="t-micro">TOOLS</dt><dd>{p.tools.join(', ')}</dd>
          <dt className="t-micro">CLIENT</dt><dd>{p.client}</dd>
          <dt className="t-micro">CREDITS</dt><dd>{p.credits.join(', ')}</dd>
        </dl>
      </section>
      {(p.concept || p.process) && (
        <section className="grid pmeta">
          {p.concept && <div className="c-half-l"><h2 className="t-micro">CONCEPT</h2><p className="t-subtitle">{p.concept}</p></div>}
          {p.process && <ol className="c-half-r t-caption pprocess">{p.process.map((s, i) => <li key={s.title}><span className="t-micro">{pad(i + 1)} — {s.title}</span><p>{s.text}</p></li>)}</ol>}
        </section>
      )}
      {(p.images.length > 0 || p.videos.length > 0) && <ProjectGallery title={p.title} images={p.images} videos={p.videos} />}
      <section className="grid pmeta"><div className="c-half-l"><h2 className="t-micro">RESULT</h2><p className="t-subtitle">{p.result}</p></div></section>
        </>
      )}
      <ClosingCTA eyebrow="LIKE THIS?" />
      {next && <TransitionLink href={`/work/${next.slug}`} label={next.title} className="next page" data-cursor="view" data-cursor-label="NEXT">
        <span className="t-micro">NEXT PROJECT</span><span className="t-display">{next.title}</span>
      </TransitionLink>}
    </article>
  );
}
