import { detailRoute } from '@/components/Detail';

const route = detailRoute('industries');
export const dynamicParams = false;
export const generateStaticParams = route.staticParams;
export const generateMetadata = route.metadata;
export default route.Page;
