// The office calls out to the driver of a running trip: a ring, a ready message, its own words; or a call, an SMS, WhatsApp.
// The web's TellDriver.jsx. The ready messages go in Bangla, like on the web: the drivers read Bangla.
import { useState } from 'react';
import { Linking, View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Foot, Head, Hint, Pill, Row, Rows, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { dial } from '../../common/trips.jsx';
import { troubleOf, wordsOf } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { Screen, TextField, useAct } from '../kit.jsx';
import { TripPill } from './TripBits.jsx';
import { smsOf, whatsappOf } from './trips.sums.js';

export const READY = ['trSayCall', 'trSayNet', 'trSayGps', 'trSayWhere'];
const findBus = (buses, id) => { for (const b of buses.values()) if (b.trip?.id === id) return b; return null; };
const stateOf = (t, m) => (m.seenAt ? ['ok', `${t.trSeen} ${t.at(m.seenAt)}`] : m.deliveredAt ? ['plan', t.trOnPhone] : ['warn', t.trNotOnPhone]);
const open = (url) => Linking.openURL(url).catch(() => {});

export default function TripTalk({ id }) {
  const t = useWords(), act = useAct(), bus = useLive((s) => findBus(s.buses, id)), heard = useLive((s) => s.talk[id] ?? 0);
  const { data, error, reload } = useGet(`/admin/trips/${id}/messages`, { on: heard, lasting: false }), [text, setText] = useState('');
  const sent = Array.isArray(data) ? [...data].reverse() : [], words = text.trim();
  const send = (what) => act.run(async () => { await api(`/admin/trips/${id}/messages`, { method: 'POST', body: what ? { text: what } : {} }); if (what && what === words) setText(''); reload(); });
  if (!bus) return <Screen title={t.trMessage}><Card><Empty icon="flag-checkered" title={t.trOverNow} /></Card></Screen>;
  const phone = bus.trip.driverPhone;
  return (
    <Screen title={`${t.trMessageTo} ${bus.trip.driverName ?? ''}`.trim()} refresh={reload}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T w={600} style={{ flex: 1 }}>{bus.name}</T><TripPill bus={bus} /></View>
      {bus.link?.kind === 'net' && <Card><T>{t.trPhoneAway}{phone ? ` ${t.trCallNow}` : ''}</T></Card>}
      <Head>{t.trSendNow}</Head>
      <Rows>
        <Row first icon="bell-ring" title={t.trRing} chevron={false} onPress={act.busy ? undefined : () => send(null)} />
        {READY.map((k) => <Row key={k} icon="message-text" title={t[k]} chevron={false} onPress={act.busy ? undefined : () => send(wordsOf('bn')[k])} />)}
      </Rows>
      <Head>{t.trOwnWords}</Head>
      <TextField label={t.trYourMessage} value={text} maxLength={200} onChangeText={setText} />
      <Foot error={act.error} busy={act.busy} disabled={!words} label={t.trSend} onPress={() => send(words)} />
      {phone ? (
        <>
          <Head>{`${t.trOrCall} ${phone}`}</Head>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small icon="phone" label={t.call} onPress={() => dial(phone)} style={{ flex: 1 }} />
            <Btn small kind="plain" label={t.trSms} onPress={() => open(smsOf(phone, words))} style={{ flex: 1 }} />
            <Btn small kind="plain" label={t.trWhatsapp} onPress={() => open(whatsappOf(phone, words))} style={{ flex: 1 }} />
          </View>
        </>
      ) : null}
      <Head>{t.trSent}</Head>
      {error && !data ? <Hint>{t.say(troubleOf(error))}</Hint> : null}
      {!sent.length ? <Hint>{t.trNoneSent}</Hint> : (
        <Rows>{sent.map((m, i) => { const [tone, state] = stateOf(t, m); return <Row key={m.id} first={!i} title={m.text ?? (m.kind === 'sos' ? t.trSosSeen : t.trRang)} sub={[t.at(m.at), m.by].filter(Boolean).join(' · ')} right={<Pill tone={tone}>{state}</Pill>} chevron={false} />; })}</Rows>
      )}
    </Screen>
  );
}
