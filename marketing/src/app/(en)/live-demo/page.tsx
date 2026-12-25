import { FleetDemo } from '@/components/FleetDemo';
import { Closing, PageHead } from '@/components/parts';
import { pageMeta } from '@/lib/meta';

const PATH = '/live-demo';
export const metadata = pageMeta({ title: 'Try a Morning at the Transport Desk', description: 'Run a short morning at the transport desk: four buses, one shift, a missing driver and a breakdown. A simulation in your browser, without login.', path: PATH });

export default function LiveDemo() {
  return (
    <>
      <PageHead h1="Run a morning from the transport desk" lead="Four buses, one shift at 8:00, and two decisions that only you can make. It takes about a minute." trail={[{ name: 'Try it', path: PATH }]} />
      <section className="section wrap"><h2 className="sr-only">The simulation</h2><p className="intro">This is a simulation. The trips and names are made up.</p><FleetDemo /></section>
      <Closing title="Now try it with your own buses" />
    </>
  );
}
