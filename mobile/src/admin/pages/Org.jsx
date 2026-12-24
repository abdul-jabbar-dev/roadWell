// The settings of the whole organization, one page for each kind: company, routes and trips, duty, rules and speed,
// notifications. Like web/src/OrgSettings.jsx; only a company admin opens it.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Head, Hint, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { api, sendPicture } from '../../common/api.js';
import { pick, ServerPicture } from '../../common/photo.jsx';
import { reloadMe, useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, Loading, Screen, TextField, useAct } from '../kit.jsx';
import { Calendar, JoinCode, NotHere, Note, SavedToggle, keyed, patchOrg } from './OrgParts.jsx';
import OrgDuty from './OrgDuty.jsx';
import Rules from './Rules.jsx';
import '../words/company.js';


const PAGES = [
  ['company', 'office-building', 'coSetCompany', 'coSetCompanySub'],
  ['trips', 'routes', 'coSetTrips', 'coSetTripsSub'],
  ['duty', 'clock-outline', 'coSetDuty', 'coSetDutySub'],
  ['rules', 'speedometer', 'coSetRules', 'coSetRulesSub'],
  ['notifications', 'bell-outline', 'coSetNotify', 'coSetNotifySub'],
];

export default function Org() {
  const t = useWords(), place = usePlace(), nav = useNav(), got = useGet(place.can('company') ? '/admin/org' : null);
  if (!place.can('company')) return <NotHere title={t.pgOrg} />;
  const SCREENS = { company: OrgCompany, trips: OrgTrips, duty: OrgDuty, rules: Rules, notifications: OrgNotify };
  return (
    <Screen title={t.pgOrg} refresh={got.reload}>
      <Hint>{t.coSetFor}{got.data?.name ? `: ${got.data.name}` : ''}</Hint>
      <Rows>{PAGES.map(([id, icon, word, sub], i) => <Row key={id} first={!i} icon={icon} title={t[word]} sub={t[sub]} onPress={() => nav.push(SCREENS[id], {})} />)}</Rows>
    </Screen>
  );
}

/** The name, the main location, the logo, the code to join, and whether money is counted. */
export function OrgCompany() {
  const t = useWords(), got = useGet('/admin/org'), d = got.data, me = useLive((s) => s.me);
  const [name, setName] = useState(null), act = useAct(), [saved, setSaved] = useState(false);
  useEffect(() => { if (d?.name != null && name == null) setName(d.name); }, [d?.name]); // eslint-disable-line
  const save = () => act.run(async () => {
    setSaved(false);
    const n = (name ?? '').trim();
    if (n.length < 2) throw keyed('coNameShort');
    await patchOrg({ name: n });
    got.reload(); setSaved(true);
  });
  return (
    <Screen title={t.coSetCompany} refresh={got.reload}>
      <Loading got={got}>
        <Card>
          <TextField label={t.name} value={name ?? ''} onChangeText={(v) => { setSaved(false); setName(v); }} maxLength={80} />
          <Trouble text={act.error} />
          <Btn small label={saved ? t.saved : t.save} icon={saved ? 'check' : undefined} busy={act.busy} onPress={save} />
        </Card>
        <Card>
          <Head>{t.coMainPlace}</Head>
          <T size={17} w={600}>{d?.base?.name ?? '—'}</T>
          <Hint>{t.coMainPlaceMore}</Hint>
        </Card>
        <Logo id={me?.logo} />
        <JoinCode code={d?.joinCode} who={t.coJoinOrgWho} onNew={async () => { await patchOrg({ new_code: true }); got.reload(); }} />
        <Card>
          <Head>{t.coMoney}</Head>
          <Hint>{t.coMoneyMore}</Hint>
          <SavedToggle label={t.coShowCosts} value={!!d?.costs} save={async (on) => { await patchOrg({ costs: on }); got.reload(); }} />
        </Card>
      </Loading>
    </Screen>
  );
}

/** The logo: riders, drivers and the team see it on top of the app. */
function Logo({ id }) {
  const t = useWords(), act = useAct(), [ask, setAsk] = useState(false);
  const choose = (from) => act.run(async () => {
    let uri;
    try { uri = await pick(from, { longest: 400 }); } catch (e) { throw keyed(e.key ?? 'badPhoto'); }
    if (!uri) return;
    await sendPicture('/files/logo/org', uri);
    await reloadMe();
  });
  return (
    <Card>
      <Head>{t.coLogo}</Head>
      <Hint>{t.coLogoMore}</Hint>
      {id ? <ServerPicture path={`/files/${id}`} resizeMode="contain" accessibilityLabel={t.coLogo} style={{ height: 96, borderRadius: 10 }} /> : <Hint>{t.coNoLogo}</Hint>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind="plain" icon="camera" label={t.camera} disabled={act.busy} onPress={() => choose('camera')} style={{ flex: 1 }} />
        <Btn small kind="plain" icon="image-outline" label={t.gallery} busy={act.busy} onPress={() => choose('gallery')} style={{ flex: 1 }} />
      </View>
      {id ? <Btn small kind="bad" icon="delete-outline" label={t.coRemoveLogo} disabled={act.busy} onPress={() => setAsk(true)} /> : null}
      <Trouble text={act.error} />
      {ask && <Confirm title={t.coRemoveLogo} text={t.coRemoveLogoMore} label={t.remove} work={async () => { await api(`/files/${id}`, { method: 'DELETE' }); await reloadMe(); }} onClose={() => setAsk(false)} />}
    </Card>
  );
}

/** Secure parcels, and the holidays and shifts of the whole organization. */
export function OrgTrips() {
  const t = useWords(), got = useGet('/admin/org');
  return (
    <Screen title={t.coSetTrips} refresh={got.reload}>
      <Loading got={got}>
        <Card>
          <Head>{t.coSecure}</Head>
          <Hint>{t.coSecureMore}</Hint>
          <SavedToggle label={t.coAskCode} value={!!got.data?.secureParcels} save={async (on) => { await patchOrg({ secure_parcels: on }); got.reload(); }} />
        </Card>
      </Loading>
      <Calendar kind="holidays" />
      <Calendar kind="shifts" />
    </Screen>
  );
}

/**
 * The office is told when a trip needs somebody. The server sends these to a browser (web push), not to this app,
 * so each computer or phone browser is switched on, by itself, on the website.
 */
export function OrgNotify() {
  const t = useWords();
  return (
    <Screen title={t.coSetNotify}>
      <Card>
        <Head>{t.coNotifyHead}</Head>
        <Hint>{t.coNotifyMore}</Hint>
        <Note icon="bell-outline">{t.coNotifyWeb}</Note>
        <T w={600}>{t.onWeb}</T>
      </Card>
    </Screen>
  );
}
