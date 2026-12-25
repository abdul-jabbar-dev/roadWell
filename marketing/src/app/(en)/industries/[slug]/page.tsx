import { Industry, industryMeta, slugs, type SlugProps } from '@/views/Industries';

export const dynamicParams = false;
export const generateStaticParams = slugs;
export const generateMetadata = (props: SlugProps) => industryMeta('en', props);

export default function Page(props: SlugProps) { return <Industry lang="en" {...props} />; }
