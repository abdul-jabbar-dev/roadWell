/** The trips of the board, with those that have ended since. */
export const withEnded = (trips, over) => (over.length && trips?.some((x) => !x.endedAt && over.includes(x.id)) ? trips.map((x) => (!x.endedAt && over.includes(x.id) ? { ...x, active: false, endedAt: Date.now() } : x)) : trips);
