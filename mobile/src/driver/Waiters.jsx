// Who stands at a stop or on the road and waits for this trip. Asked for only while the driver looks.
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { api } from '../common/api.js';
import { dial } from '../common/trips.jsx';
import { Hint, Icon, Row, Rows, Sheet, useWords } from '../common/ui.jsx';

/** `at`: { ids, name, n } */
export default function Waiters({ at, onClose }) {
  const t = useWords(), [list, setList] = useState(null), key = at.ids.join();
  useEffect(() => {
    let mine = true;
    Promise.all(key.split(',').map((id) => api(`/waiting/people?spot=${id}`))).then((all) => mine && setList(all.flat()), () => mine && setList([]));
    return () => { mine = false; };
  }, [key, at.n]);
  return (
    <Sheet title={`${t.n(at.n)} ${t.waitingHere}`} lead={at.name ?? t.onRoad} onClose={onClose}>
      {!list ? <Hint center>{t.wait}</Hint> : !list.length ? <Hint center>{t.nobody}</Hint> : <Rows>{list.map((p, i) => (
        <Row key={i} first={!i} icon={p.priority ? 'star' : 'account'} title={p.name} sub={[p.memberId, t.span(Date.now() - p.since)].filter(Boolean).join(', ')}
          right={p.phone ? <Pressable accessibilityRole="button" accessibilityLabel={`${t.call} ${p.name}`} hitSlop={8} onPress={() => dial(p.phone)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="phone" size={26} c="accent" /></Pressable> : null} />))}</Rows>}
    </Sheet>
  );
}
