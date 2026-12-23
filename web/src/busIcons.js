/** The kinds of bus an admin can pick: the symbol in lists, and the size of the body on the map (px). */
export const BUS_ICONS = {
  bus: { emoji: '🚌', label: 'Bus', w: 20, h: 40 },
  coach: { emoji: '🚍', label: 'Big coach', w: 22, h: 44 },
  double: { emoji: '🚎', label: 'Double-decker', w: 22, h: 42 },
  mini: { emoji: '🚐', label: 'Minibus', w: 18, h: 32 },
  truck: { emoji: '🚚', label: 'Pickup or van', w: 20, h: 38 },
  car: { emoji: '🚗', label: 'Car', w: 16, h: 28 },
};
export const BUS_TYPES = {
  all: 'Everyone',
  priority: '★ Priority',
};
export const isPriority = (bus, trip) => (trip?.audience ?? bus?.audience) === 'priority';
export const iconOf = (bus) => BUS_ICONS[bus?.icon] ?? BUS_ICONS.bus;
