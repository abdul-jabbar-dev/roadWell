// Which vehicles have been driving too fast for a while. The server judges every position by the organization's speed
// limit (Rules) and writes it down, so it counts whether this page is open or not; here it is only shown.

/** -> [{ bus, kmh, since, limit }] */
export function useSpeeding(list) {
  return list.filter((bus) => bus.online && bus.trip && bus.speeding).map((bus) => ({ bus, ...bus.speeding }));
}
