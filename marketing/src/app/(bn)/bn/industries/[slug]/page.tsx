import { Industry, industryMeta, slugs, type SlugProps } from '@/views/Industries';

export const dynamicParams = false;
export const generateStaticParams = slugs;
export const generateMetadata = (props: SlugProps) => industryMeta('bn', props);

export default function Page(props: SlugProps) { return <Industry lang="bn" {...props} />; }
