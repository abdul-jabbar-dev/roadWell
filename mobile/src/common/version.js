// Which version is newer. No phone code in here, so that it can be tested.
const parts = (v) => String(v).split('.').map(Number);
export function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
