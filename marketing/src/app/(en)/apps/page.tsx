import Image from 'next/image';
import { Answers, Closing, PageHead } from '@/components/parts';
import { APPS } from '@/content/apps';
import { pageMeta } from '@/lib/meta';
import { LOGIN_URL } from '@/lib/site';

const PATH = '/apps';
export const metadata = pageMeta({ title: 'Rider, Driver and Admin Apps', description: 'One app for passengers, one for drivers and one for your transport team. See what each person can do with Routewell, on the phone or in the browser.', path: PATH });

export default function Apps() {
  return (
    <>
      <PageHead h1="One app for each person in the journey" lead="Passengers, drivers and your transport team see the same trip. Each of them sees only what they need." trail={[{ name: 'Apps', path: PATH }]}>
        <nav className="jump" aria-label="On this page">{APPS.map((a) => <a key={a.id} href={`#${a.id}`}>{a.name}</a>)}</nav>
      </PageHead>
      {APPS.map((a, i) => (
        <section className={`section ${i % 2 ? 'white' : ''}`} key={a.id} id={a.id}>
          <div className={`wrap app-show ${a.image.wide ? 'wide' : ''}`}>
            <figure className={a.image.wide ? 'shot' : 'phone'}>
              <Image src={a.image.src} alt={a.image.alt} sizes={a.image.wide ? '(min-width: 1200px) 1120px, 94vw' : '300px'} />
              <figcaption>Demo data</figcaption>
            </figure>
            <div>
              <h2>{a.name}</h2>
              <p className="who">{a.who}</p>
              <p>{a.lead}</p>
              <Answers rows={a.does.map((d) => ({ need: d.title, answer: d.text }))} />
            </div>
          </div>
        </section>
      ))}
      <section className="section green"><div className="wrap narrow"><h2>On iPhone and computer, too</h2><p>The apps are for Android. On an iPhone or a computer, <a href={LOGIN_URL}>open Routewell in the browser</a>.</p></div></section>
      <Closing />
    </>
  );
}
