// Who may do what, one role at a time: the same matrix as the web (web/src/roles.js). The roles are the same for every
// organization and cannot be changed; the server decides (server/src/scope.js).
import { useState } from 'react';
import { Hint, Row, Rows, useWords } from '../../common/ui.jsx';
import { Picker, Screen } from '../kit.jsx';
import { MATRIX, ROLES } from './company.sums.js';
import '../words/company.js';

export default function TeamRoles() {
  const t = useWords(), [role, setRole] = useState(0);
  return (
    <Screen title={t.coPermissions}>
      <Hint>{t.coRolesFixed}</Hint>
      <Picker label={t.coRole} value={role} onChange={setRole} options={ROLES.map((r, i) => ({ value: i, label: t[r] }))} />
      <Rows>{MATRIX.map(([what, ...cells], i) => <Row key={what} first={!i} title={t[what]} tone={cells[role] === 'coMayNo' ? 'muted' : 'text'} right={t[cells[role]]} chevron={false} icon={cells[role] === 'coMayNo' ? 'close' : 'check'} />)}</Rows>
    </Screen>
  );
}
