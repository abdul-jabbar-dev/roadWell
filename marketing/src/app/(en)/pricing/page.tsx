import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, EXTRA_BUS, OFFER, taka, TRIAL_DAYS } from '@/lib/pricing';
import { Pricing } from '@/views/Pricing';

export const metadata = pageMeta({
  title: 'Fleet and Bus Tracking Software Price in Bangladesh',
  description: `Free for ${TRIAL_DAYS} days with ${BASE_BUSES} vehicles. Then ${taka(BASE_PRICE)} a month${OFFER ? ' (launch offer)' : ''}, and ${taka(EXTRA_BUS)} for each extra vehicle. No GPS device and no setup fee.`,
  path: '/pricing', both: true,
});

export default function Page() { return <Pricing lang="en" />; }
