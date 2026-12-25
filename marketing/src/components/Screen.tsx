import Image from 'next/image';
import type { Screen as Picture } from '@/content/screens';

/** A picture of the app: a wide one in a window, a tall one in a phone. */
export function Screen({ screen, text, sizes }: { screen: Picture; text?: string; sizes?: string }) {
  const tall = screen.src.height > screen.src.width;
  return (
    <figure className={tall ? 'phone' : 'window'}>
      <Image src={screen.src} alt={screen.alt} sizes={sizes ?? (tall ? '300px' : '(min-width: 1100px) 740px, 94vw')} />
      {text && <figcaption>{text}</figcaption>}
    </figure>
  );
}
