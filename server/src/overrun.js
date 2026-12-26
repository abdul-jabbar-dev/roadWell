// What still works when a plan is over: the trips that are on the road can be finished (billing.js says for how long).
import { billingOf, tripsMayFinish } from './billing.js';
import { orgOf } from './orgs.js';
import { closeTrip, tripOfDriver, tripsRunning } from './tracking.js';

/** A driver with a trip of their own on the road, and the riders while any vehicle is: nothing new can be started. */
export function finishing(user) {
  const org = orgOf(user.orgId);
  if (!tripsMayFinish(org)) return false;
  return user.role === 'driver' ? !!tripOfDriver(user.id) : user.role === 'rider' && tripsRunning(org.id).length > 0;
}

/** Ends what is still on the road when the hours are up; returns the views to send out. `org`: one whose plan is over. */
export function endOverrun(org) {
  return tripsMayFinish(org) || billingOf(org).state !== 'expired' ? [] : tripsRunning(org.id).map((d) => closeTrip(d.bus_id, 'expired'));
}
