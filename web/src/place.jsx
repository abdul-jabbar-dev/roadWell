// Where an admin is working: the whole organization, or one branch of it. Riders and drivers have no such choice.
import { createContext, useContext } from 'react';
import { Field } from './Form.jsx';

const all = () => true;
const everywhere = { branches: [], id: 'all', branch: null, inPlace: all, follows: false, can: () => false, company: false };
export const PlaceContext = createContext(everywhere);
export const usePlace = () => useContext(PlaceContext);

export function makePlace(user, branches, id) {
  const can = (what) => !!user.can?.includes(what), company = can('company');
  return {
    branches, id, can, company,
    branch: branches.find((b) => b.id === id) ?? null,
    follows: !company && !!user.trackAll, // sees the buses of every branch on the map
    // The server already leaves out what this person may not see. Those who follow every bus get more buses than they work with.
    inPlace: (branchId) => (id === 'all' ? company || user.branchIds?.includes(branchId) : branchId === id),
  };
}

/** The branch something new belongs to, when nobody chose one. */
export const homeBranch = (place) => (place.id !== 'all' ? place.id : place.company ? null : place.branches[0]?.id ?? null);

/** Choose the branch of a route, bus or person. Nothing is shown while there is no choice. */
export function BranchSelect({ value, onChange, label = 'Branch', bare, ...rest }) {
  const { branches, company } = usePlace();
  if (!branches.length || (!company && branches.length < 2)) return null;
  const select = (
    <select aria-label={bare ? label : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} {...rest}>
      {company && <option value="">Whole organization</option>}
      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
  return bare ? select : <Field label={label}>{select}</Field>;
}
