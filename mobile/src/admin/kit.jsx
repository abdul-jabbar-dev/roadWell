// What every admin page is made of, on top of common/ui.jsx: a page with Back, forms, choosing, asking "sure?", loading.
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, View } from 'react-native';
import { Btn, Card, Empty, Field, Foot, Hint, Icon, Input, Page, Row, Rows, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { usePull } from '../common/person.jsx';
import { troubleOf } from '../common/words.js';
import { useNav } from './nav.jsx';
import { fits, isDay, minutesOf, numberOf } from './sums.js';

/** A page of the admin. With Back when it was opened from another page. `refresh`: pull down asks again (a function). */
export function Screen({ title, right, refresh, children }) {
  const nav = useNav(), pull = usePull(...(refresh ? [refresh] : []));
  return <Page title={title} onBack={nav.depth ? nav.back : undefined} right={right} refresh={pull}>{children}</Page>;
}

/** One thing to do at a time, with its fault. `run(work)`: true when it worked. */
export function useAct() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), alive = useRef(true);
  const run = useCallback(async (work) => {
    setBusy(true); setError('');
    try { await work(); return true; } catch (e) { if (alive.current) setError(e.status === 403 ? 'notAllowed' : troubleOf(e)); return false; } finally { if (alive.current) setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

/** While the first answer comes: a turning wheel; when it does not come: why, and again. */
export function Loading({ got: { data, error, reload } = {}, children }) {
  const t = useWords();
  if (data != null) return <>{error ? <Hint size={14}>{t.say(troubleOf(error))}</Hint> : null}{children}</>;
  if (error) return <View style={{ gap: 10 }}><Trouble text={troubleOf(error)} /><Btn small kind="plain" label={t.again} onPress={reload} /></View>;
  return <ActivityIndicator style={{ marginVertical: 30 }} />;
}

/** A list in a card; `empty` when there is nothing. `items` are drawn by `row(item, first)`. */
export function List({ items, row, empty, max }) {
  const t = useWords(), [all, setAll] = useState(false);
  if (!items?.length) return <Card><Empty title={empty ?? t.nothingYet} icon="information-outline" /></Card>;
  const shown = max && !all ? items.slice(0, max) : items;
  return <><Rows>{shown.map((x, i) => row(x, i === 0, i))}</Rows>{shown.length < items.length && <Btn small kind="plain" label={`${t.loadMore} (${t.n(items.length - shown.length)})`} onPress={() => setAll(true)} />}</>;
}

export function SearchBox({ value, onChange, label }) {
  const t = useWords();
  return <View><Input accessibilityLabel={label ?? t.search} placeholder={label ?? t.search} value={value} onChangeText={onChange} autoCorrect={false} returnKeyType="search" style={{ paddingLeft: 44 }} /><Icon name="magnify" c="muted" style={{ position: 'absolute', left: 14, top: 14 }} /></View>;
}
/** Search over a list: [query, setQuery, filtered]. `keys(item)`: the texts that are searched. */
export function useSearch(items, keys) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => (items ?? []).filter((x) => fits(q, ...keys(x))), [items, q]); // eslint-disable-line
  return [q, setQ, shown];
}

export const Text_ = ({ label, hint, ...rest }) => <Field label={label}><Input accessibilityLabel={label} {...rest} />{hint ? <Hint size={14}>{hint}</Hint> : null}</Field>;
export { Text_ as TextField };
export const NumberField = (p) => <Text_ keyboardType="decimal-pad" {...p} value={p.value == null ? '' : String(p.value)} />;
export const TimeField = (p) => { const t = useWords(); return <Text_ keyboardType="numbers-and-punctuation" placeholder="07:30" hint={t.timeHint} maxLength={5} {...p} />; };
export const DateField = (p) => { const t = useWords(); return <Text_ keyboardType="numbers-and-punctuation" placeholder="2026-12-31" hint={t.dateHint} maxLength={10} {...p} />; };
/** Checks typed values; the first fault, or ''. `checks`: [[kind, value, required]], kind: text, number, time, date. */
export function faultOf(checks) {
  for (const [kind, value, need] of checks) {
    const empty = value == null || String(value).trim() === '';
    if (empty) { if (need) return 'required'; continue; }
    if (kind === 'number' && Number.isNaN(numberOf(value))) return 'badNumber';
    if (kind === 'time' && minutesOf(value) == null) return 'badTime';
    if (kind === 'date' && !isDay(value)) return 'badDate';
  }
  return '';
}

/** On or off, in a row of its own. */
export function Toggle({ label, sub, value, onChange, disabled, first = true }) {
  const c = useColors();
  return <Rows><Row first={first} title={label} sub={sub} chevron={false} right={<Switch accessibilityLabel={label} disabled={disabled} value={!!value} onValueChange={onChange} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" />} /></Rows>;
}

/**
 * One of many, chosen in a window. `options`: [{ value, label, sub }]. `none`: the word for choosing nothing (then null).
 * `many`: several values, `value` is then a list.
 */
export function Picker({ label, value, options, onChange, none, many, disabled, searchable = options?.length > 8 }) {
  const t = useWords(), c = useColors(), [open, setOpen] = useState(false), [q, setQ] = useState('');
  const list = options ?? [], picked = many ? list.filter((o) => (value ?? []).includes(o.value)) : list.filter((o) => o.value === value);
  const shown = list.filter((o) => fits(q, o.label, o.sub));
  const text = picked.length ? picked.map((o) => o.label).join(', ') : none ?? t.choose;
  const pick = (v) => { if (!many) { onChange(v); setOpen(false); return; } const now = value ?? []; onChange(now.includes(v) ? now.filter((x) => x !== v) : [...now, v]); };
  return (
    <Field label={label}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${text}`} disabled={disabled} onPress={() => setOpen(true)} android_ripple={{ color: c.ripple }} style={{ minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: disabled ? 0.5 : 1 }}>
        <T size={17} c={picked.length ? 'text' : 'muted'} style={{ flex: 1 }} numberOfLines={2}>{text}</T><Icon name="chevron-down" c="muted" />
      </Pressable>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)} foot={many ? <Btn label={t.done} onPress={() => setOpen(false)} /> : null}>
          {searchable && <SearchBox value={q} onChange={setQ} />}
          <Rows>
            {none && !many && <Row first title={none} right={value == null ? <Icon name="check" c="accent" /> : null} chevron={false} onPress={() => pick(null)} />}
            {shown.map((o, i) => { const on = many ? (value ?? []).includes(o.value) : o.value === value; return <Row key={String(o.value)} first={!none && i === 0} title={o.label} sub={o.sub} right={on ? <Icon name="check" c="accent" /> : null} chevron={false} onPress={() => pick(o.value)} />; })}
          </Rows>
          {!shown.length && <Empty title={t.notFound} icon="magnify" />}
        </Sheet>
      )}
    </Field>
  );
}

/** "Sure?" before something that cannot be taken back. `work` runs when they say yes; the window closes when it worked. */
export function Confirm({ title, text, label, kind = 'stop', work, onClose, onDone }) {
  const t = useWords(), act = useAct();
  const yes = async () => { if (await act.run(work)) { onClose(); onDone?.(); } };
  return <Sheet title={title} busy={act.busy} onClose={onClose} foot={<Foot error={act.error} onBack={onClose} busy={act.busy} kind={kind} label={label ?? t.yes} onPress={yes} />}>{text ? <T size={17}>{text}</T> : null}</Sheet>;
}

/** A form in a window from below. `save` does the work; the window closes when it worked. `fault`: a check before. */
export function FormSheet({ title, lead, label, kind, fault, save, onClose, onDone, children }) {
  const t = useWords(), act = useAct();
  const go = async () => { const f = fault?.() ?? ''; if (f) return act.setError(f); if (await act.run(save)) { onClose(); onDone?.(); } return undefined; };
  return <Sheet title={title} lead={lead} busy={act.busy} onClose={onClose} foot={<Foot error={act.error} onBack={onClose} busy={act.busy} kind={kind} label={label ?? t.save} onPress={go} />}>{children}</Sheet>;
}

/** A few numbers side by side. `items`: [[label, value]]. */
export const Stats = ({ items }) => <Card style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>{items.filter(Boolean).map(([k, v]) => <View key={k} style={{ minWidth: '33%', flexGrow: 1 }}><T size={24} w={800}>{v}</T><Hint size={14}>{k}</Hint></View>)}</Card>;

/** A label and its value, in a row of a card. */
export const Line_ = ({ label, value, first }) => (value == null || value === '' ? null : <Row first={first} title={label} right={String(value)} chevron={false} />);
export { Line_ as InfoRow };
