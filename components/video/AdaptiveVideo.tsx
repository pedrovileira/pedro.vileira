'use client';
import { useState, type Ref, type VideoHTMLAttributes } from 'react';

// <video> que tenta as fontes em ordem (MP4 convertido → arquivo original) e avisa só se TODAS falharem.
type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src' | 'onError'> & { sources: string[]; onAllFailed?: () => void; ref?: Ref<HTMLVideoElement> };
export function AdaptiveVideo({ sources, onAllFailed, ref, ...rest }: Props) {
  const [i, setI] = useState(0);
  return <video key={sources[i]} ref={ref} src={sources[i]} {...rest} onError={() => { if (i < sources.length - 1) setI(i + 1); else onAllFailed?.(); }} />;
}
