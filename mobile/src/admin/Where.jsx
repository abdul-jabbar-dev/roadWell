// The choice of where the admin works: the whole organization, all of their branches, or one branch.
import { Picker } from './kit.jsx';
import { useWords } from '../common/ui.jsx';
import { setPlace } from './place.js';

export function BranchPicker({ place }) {
  const t = useWords();
  if (!place.branches.length || place.only) return null; // nothing to choose
  const options = [{ value: 'all', label: place.company ? t.wholeOrg : t.allBranches }, ...place.branches.map((b) => ({ value: b.id, label: b.name, sub: b.status === 'paused' ? t.paused : b.code || undefined }))];
  return <Picker label={t.pickBranch} value={place.id} options={options} onChange={setPlace} />;
}
