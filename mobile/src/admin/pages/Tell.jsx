// The office calls out to a driver on the road: a ring, a ready message or its own words, and a call. The same as
// web/src/TellDriver.jsx. A message waits on the server until the phone has it, and shows when the driver saw it.
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Btn, Card, Field, Hint, Input, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { troubleOf, wordsOf } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { useAct } from '../kit.jsx';
import { digits, messageState, smsLink, tripState, whatsappLink } from './today.sums.js';
import '../words/today.js';

// Ready messages go out in Bangla, as on the web: drivers read Bangla, whatever the office reads.
const READY = ['tdReadyCall', 'tdReadyNet', 'tdReadyGps', 'tdReadyWhere'];
const open = (url) => Linking.openURL(url).catch(() => {});
export const call = (phone) => open(`tel:${digits(phone)}`);
/** Without a text it is a poke: the phone of the driver rings. */
export const tellDriver = (tripId, text) => api(`/admin/trips/${tripId}/messages`, { method: 'POST', body: text ? { text } : {} });

/** The state of a trip in a few words, for a Pill. */
export function stateText(t, b) {
  const s = tripState(b);
  if (s.key === 'delay') return t.delay(s.delay);
  return s.minutes ? `${t[s.key]}, ${t.n(s.minutes)} ${t.minute}` : t[s.key];
}

/** A sheet to reach the driver of a running trip. `tripId`; `onClose`. */
export default function Tell({ tripId, onClose }) {
  const t = useWords(), buses = useLive((s) => s.buses), changes = useLive((s) => s.talk?.[tripId] ?? 0);
  const bus = [...buses.values()].find((b) => b.trip?.id === tripId);
  const sent = useGet(`/admin/trips/${tripId}/messages`, { on: changes, lasting: false }), act = useAct(), [text, setText] = useState('');
  const words = text.trim();
  const tell = async (say) => { if (await act.run(() => tellDriver(tripId, say))) { if (say && say === words) setText(''); sent.reload(); } };
  if (!bus) return <Sheet title={t.tdTellTitle} onClose={onClose}><Card><T>{t.tdTripOver}</T></Card></Sheet>;
  const { driverName, driverPhone: phone } = bus.trip, list = Array.isArray(sent.data) ? sent.data : [];
  return (
    <Sheet title={`${t.tdTellTo} ${driverName ?? ''}`.trim()} lead={bus.name} busy={act.busy} onClose={onClose}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Pill tone={tripState(bus).tone}>{stateText(t, bus)}</Pill></View>
      {bus.link?.kind === 'net' && <Hint>{t.tdNetNote}{phone ? ` ${t.tdNetCall}` : ''}</Hint>}
      <Field label={t.tdPressSend}>
        <View style={{ gap: 8 }}>
          <Btn small kind="plain" icon="bell-ring" label={t.tdRing} disabled={act.busy} onPress={() => tell()} />
          {READY.map((k) => <Btn key={k} small kind="plain" label={t[k]} disabled={act.busy} onPress={() => tell(wordsOf('bn')[k])} />)}
        </View>
      </Field>
      <Field label={t.tdOwnWords}>
        <Input accessibilityLabel={t.tdYourMessage} placeholder={t.tdYourMessage} maxLength={200} value={text} onChangeText={setText} />
        <Btn small icon="message-text" label={t.tdSend} busy={act.busy} disabled={!words} onPress={() => tell(words)} />
      </Field>
      <Trouble text={act.error} />
      {phone ? (
        <Field label={`${t.tdOrCall} ${phone}`}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small icon="phone" label={t.call} onPress={() => call(phone)} style={{ flex: 1 }} />
            <Btn small kind="plain" label={t.tdSms} onPress={() => open(smsLink(phone, words))} style={{ flex: 1 }} />
            <Btn small kind="plain" label={t.tdWhatsapp} onPress={() => open(whatsappLink(phone, words))} style={{ flex: 1 }} />
          </View>
        </Field>
      ) : null}
      {sent.error && !list.length ? <Trouble text={troubleOf(sent.error)} /> : null}
      {list.length > 0 && (
        <Field label={t.tdSentHere}>
          <Rows>{[...list].reverse().map((m, i) => { const [tone, key] = messageState(m); return (
            <Row key={m.id} first={i === 0} icon={m.text ? 'message-text' : m.kind === 'sos' ? 'check-circle' : 'bell-ring'} chevron={false}
              title={m.text ?? (m.kind === 'sos' ? t.tdSosSeen : t.tdRang)} sub={[t.at(m.at), m.by].filter(Boolean).join(' · ')}
              right={<Pill tone={tone}>{key === 'tdSeen' && m.seenAt ? `${t.tdSeen} ${t.at(m.seenAt)}` : t[key]}</Pill>} />
          ); })}</Rows>
        </Field>
      )}
    </Sheet>
  );
}

/** Ring, message and call, in a row: for a card about one driver. */
export function Reach({ bus, onTell, ring }) {
  const t = useWords(), phone = bus?.trip?.driverPhone;
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      {phone ? <Btn small icon="phone" label={t.call} onPress={() => call(phone)} /> : null}
      {ring}
      {onTell ? <Btn small kind="plain" icon="message-text" label={t.tdMessage} onPress={onTell} /> : null}
    </View>
  );
}
