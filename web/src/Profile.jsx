// A person about themselves: picture, phone, what the office knows, and the switches that are only theirs. A page for riders and drivers, a window for the office.
import { useState } from 'react';
import { api } from './api.js';
import { useOrg } from './brand.js';
import { useGet } from './useGet.js';
import { useLang, numberIn, plainDigits } from './guestWords.js';
import { DRIVER_WORDS, dateIn, troubleOf, say } from './driverWords.js';
import { PickPicture } from './media.jsx';
import { RemindItem } from './RemindMe.jsx';
import { ChangePassword } from './Password.jsx';
import Icon from './icons.jsx';

const SOON = 30 * 86_400_000;
export default function Profile({ user, refresh, onLogout }) {
  const [mine, otherLang] = useLang(), driver = user.role === 'driver', lang = driver ? mine : 'en', t = DRIVER_WORDS[lang], w = t.me; // only drivers read Bangla here
  const { name: company } = useOrg() ?? {}, { data: me, error, reload } = useGet('/me/profile');
  const facts = me && [[w.email, me.email], [w.id, me.memberId], [w.branch, me.branch], [w.vendor, me.vendor], driver && [w.contract, w.kinds[me.driverType]], me.vehicle && [w.vehicle, `${me.vehicle.name}, ${me.vehicle.plate}`], me.until && [w.until, dateIn(lang, me.until - 1)]].filter((x) => x && x[1]);
  const m = me?.month, now = Date.now();
  return (
    <div className="profile">
      <header>
        <PickPicture kind="avatar" owner={user.id} id={user.avatar} label={w.picture} words={w.pick} onChange={refresh}><span>{user.name.slice(0, 1)}</span></PickPicture>
        <div><h1>{user.name}</h1><p>{w.roles[user.role]}, {company}</p></div>
      </header>
      {error && <p className="error" role="alert">{say(t, lang, error)}</p>}
      {m && <section><h2>{w.month}</h2><div className="figures">
        <div><span>{w.trips}</span><strong>{numberIn(lang, m.trips)}</strong></div>
        <div><span>{w.hours}</span><strong>{numberIn(lang, m.ms / 3_600_000)}</strong></div>
        {m.km > 0 && <div><span>{t.km}</span><strong>{numberIn(lang, m.km)}</strong></div>}
      </div></section>}
      {me && <dl className="facts"><Phone key={me.phone} phone={me.phone} w={w} t={t} lang={lang} onDone={() => Promise.all([reload(), refresh()])} />{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {me?.papers?.length > 0 && <section><h2>{w.papers}</h2><dl className="facts">{me.papers.map((p) => <div key={p.title}><dt>{p.title}</dt><dd><span className={`pill ${p.until <= now ? 'bad' : p.until - now < SOON ? 'wait' : 'ok'}`}>{p.until <= now ? w.ended : w.ends} {dateIn(lang, p.until - 1)}</span></dd></div>)}</dl></section>}
      <nav aria-label={w.settings}>
        {driver && <button className="item" onClick={otherLang}><span className="item-mark" aria-hidden="true">অ</span> {w.lang}</button>}
        {driver && <RemindItem w={t.remind} lang={lang} />}
        <ChangePassword label={w.password} />
        {onLogout && <button className="item" onClick={onLogout}><Icon name="logout" /> {t.menu.logout}</button>}
      </nav>
    </div>
  );
}

function Phone({ phone, w, t, lang, onDone }) {
  const [text, setText] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false); // text: null while nobody writes
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/me/profile', { method: 'PATCH', body: { phone: text } }); await onDone(); setText(null); } catch (e2) { setError(e2.status === 400 ? 'badPhone' : troubleOf(e2)); }
    setBusy(false);
  };
  if (text == null) return <div><dt>{w.phone}</dt><dd>{phone ?? w.noPhone} <button className="link" onClick={() => setText(phone ?? '')}>{w.change}</button></dd></div>;
  return (
    <form className="profile-phone" onSubmit={save} noValidate>
      <label>{w.phone}<input type="tel" value={text} autoFocus maxLength={20} onChange={(e) => { setError(''); setText(plainDigits(e.target.value)); }} /></label><p className="muted">{w.phoneWhy}</p>
      {error && <p className="error" role="alert">{say(t, lang, error)}</p>}
      <div className="row"><button type="button" className="ghost" disabled={busy} onClick={() => setText(null)}>{t.back}</button><button disabled={busy || !text.trim()}>{busy ? t.saving : t.save}</button></div>
    </form>
  );
}
