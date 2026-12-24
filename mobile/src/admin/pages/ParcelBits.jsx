// What the parcel pages share: the live list, the message for the receiver, and sharing a text from the phone.
import { Share } from 'react-native';
import { useGet, useLive } from '../live.js';
import { amountIn, numberIn, wordsOf } from '../../common/words.js';
import '../words/ops.js';

/** Every parcel this person may see, asked again when parcels moved. The list and the page of one parcel share it. */
export function useParcels() {
  const cargo = useLive((s) => s.cargo);
  return useGet('/admin/parcels', { on: cargo });
}

/** To the receiver, who may read only Bangla, as on the web. With the list they can check the driver's count themselves. */
export function receiverText(org, p) {
  const w = wordsOf('bn'), name = org?.name ?? '';
  return [
    p.items?.length ? `${name}: ${w.opRcvComing} #${p.id}: ${p.items.map((i) => `${amountIn('bn', i.loaded ?? i.qty, i.unit)} ${i.name}`).join(', ')}। ${w.opRcvCount}` : `${name}: ${w.opRcvComing} “${p.item}” (#${p.id})।`,
    p.cod > 0 && `${w.opRcvPay} ৳${numberIn('bn', p.cod)}।`,
    p.code && `${w.opRcvCode} ${p.code}। ${w.opRcvCodeMore}`,
  ].filter(Boolean).join(' ');
}

/** The phone's own share window: WhatsApp, SMS, e-mail or a file app. Nothing is kept by this app. */
export const shareText = (message, title) => Share.share({ message, title }).catch(() => {});
