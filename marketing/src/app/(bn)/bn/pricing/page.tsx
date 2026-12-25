import { pageMeta } from '@/lib/meta';
import { DAY_RATE, takaBn, TRIAL_DAYS } from '@/lib/pricing';
import { Pricing } from '@/views/Pricing';

export const metadata = pageMeta({
  title: 'বাস ও ফ্লিট ট্র্যাকিং সফটওয়্যারের দাম',
  description: `${TRIAL_DAYS.toLocaleString('bn-BD')} দিন ফ্রি। তারপর মাসিক প্ল্যানে গাড়িপ্রতি দিনে ${takaBn(DAY_RATE)}। যন্ত্র বা সেটআপ ফি নেই।`,
  path: '/pricing', lang: 'bn', both: true,
});

export default function Page() { return <Pricing lang="bn" />; }
