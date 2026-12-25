import { pageMeta } from '@/lib/meta';
import { BASE_BUSES, BASE_PRICE, EXTRA_BUS, OFFER, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import { Pricing } from '@/views/Pricing';

export const metadata = pageMeta({
  title: 'বাস ও ফ্লিট ট্র্যাকিং সফটওয়্যারের দাম',
  description: `${BASE_BUSES.toLocaleString('bn-BD')}টি গাড়ি নিয়ে ${TRIAL_DAYS.toLocaleString('bn-BD')} দিন ফ্রি। তারপর মাসে ${takaBn(BASE_PRICE)}${OFFER ? ' (লঞ্চিং অফার)' : ''}, বাড়তি প্রতি গাড়ি ${takaBn(EXTRA_BUS)}। যন্ত্র বা সেটআপ ফি নেই।`,
  path: '/pricing', lang: 'bn', both: true,
});

export default function Page() { return <Pricing lang="bn" />; }
