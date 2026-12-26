// The words of the owner's panel (Owner.jsx).
export const W = {
  title: 'Owner panel', email: 'Email', password: 'Password', enter: 'Log in', out: 'Log out',
  customers: 'Subscribers', buses: 'Active vehicles', requests: 'Purchase requests', none: 'Nothing waits.', activity: 'What you did',
  see: 'Screenshot', approve: 'Approve', reject: 'Reject', why: 'Why not', activate: 'Activate a plan', endTrial: 'Cancel free trial', endTrialSure: 'Their free time ends now. They cannot use the service until they buy a plan. Trips on the road have some hours to finish.', plan: 'Plan', vehicles: 'Vehicles', days: 'Days', method: 'Paid by', reference: 'Transaction ID',
  state: { trial: 'Trial', paid: 'Paid', grace: 'Payment due', expired: 'Stopped' }, plans: { daily: 'Daily', monthly: 'Monthly', enterprise: 'Enterprise', none: 'No plan yet' },
  uses: (c) => `${c.buses} of ${c.maxBuses} vehicles · ${c.people.driver ?? 0} drivers · ${c.people.rider ?? 0} riders · ${c.people.admin ?? 0} office · ${c.trips30} trips and ${c.parcels30} parcels in 30 days`,
  amount: (a) => `To be received: ৳${Number(a).toLocaleString('en-IN')}`, approved: 'Approved', rejected: 'Rejected',
};
