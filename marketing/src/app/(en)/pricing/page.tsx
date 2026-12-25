import { pageMeta } from '@/lib/meta';
import { DAY_RATE, taka, TRIAL_DAYS } from '@/lib/pricing';
import { Pricing } from '@/views/Pricing';

export const metadata = pageMeta({
  title: 'Fleet and Bus Tracking Software Price in Bangladesh',
  description: `Free for ${TRIAL_DAYS} days. Then ${taka(DAY_RATE)} a vehicle a day in the monthly plan. No GPS device and no setup fee.`,
  path: '/pricing', both: true,
});

export default function Page() { return <Pricing lang="en" />; }
