// The rules for trips and the speed limit of the whole organization: each is allowed, a warning or a stop, some with a
// number. Like OrgRules of web/src/Rules.jsx. They count for every start of a trip, also by a driver or a schedule.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Hint, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Loading, NumberField, Screen, useAct } from '../kit.jsx';
import { numberOf } from '../sums.js';
import { RULES, ruleValue } from './company.sums.js';
import { keyed } from './OrgParts.jsx';
import '../words/company.js';

const LEVEL = { off: 'coAllow', warn: 'coWarn', stop: 'coStop' };

export default function Rules() {
  const t = useWords(), got = useGet('/admin/rules'), place = usePlace();
  const edit = place.can('company');
  const put = async (k, r) => { await api('/admin/rules', { method: 'PUT', body: { [k]: r } }); got.reload(); };
  return (
    <Screen title={t.coSetRules} refresh={got.reload}>
      <Hint>{t.coRulesMore}</Hint>
      <Loading got={got}>
        {RULES.map(([k, levels, unit]) => got.data?.[k] ? <OneRule key={k} id={k} rule={got.data[k]} levels={levels} unit={unit} edit={edit} put={put} /> : null)}
      </Loading>
    </Screen>
  );
}

function OneRule({ id, rule, levels, unit, edit, put }) {
  const t = useWords(), act = useAct(), [value, setValue] = useState(null);
  const typed = value ?? String(rule.value ?? '');
  const level = (l) => { if (edit && l !== rule.level) act.run(() => put(id, { level: l })); };
  const saveValue = () => act.run(async () => {
    const n = ruleValue(typed, numberOf);
    if (n == null) throw keyed('coBadRuleValue');
    await put(id, { value: n });
    setValue(null);
  });
  return (
    <Card>
      <T size={17} w={600}>{t[`coRule_${id}`]}</T>
      <Hint>{t[`coRule_${id}_more`]}</Hint>
      <Choice value={rule.level} onChange={level} options={levels.map((l) => [l, t[LEVEL[l]]])} />
      {unit && rule.level !== 'off' && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><NumberField label={`${t.coLimit} (${t[unit]})`} value={typed} editable={edit} onChangeText={setValue} maxLength={4} /></View>
          {edit && value != null && String(value) !== String(rule.value) && <Btn small label={t.save} busy={act.busy} onPress={saveValue} />}
        </View>
      )}
      <Trouble text={act.error} />
    </Card>
  );
}
