import { type RefObject, useEffect } from 'react';

const FOLLOW = 18;                   // px that the map leans after the mouse
const PULL = { x: 140, y: 90 };      // px that it can be dragged. The picture is larger than the hero by more than this.
const TILT = { perDegree: 2.2, most: 42 };
const clamp = (v: number, most: number) => Math.min(Math.max(v, -most), most);

/**
 * Lets the map in `area` move a little. With a mouse: it leans after the pointer, and can be dragged.
 * On a phone: it follows the tilt, where the browser gives it without asking. iPhones do not, so there it stands still.
 * Nothing here listens to touch, so scrolling is never held up.
 */
export function useSway(area: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = area.current, city = el?.querySelector<HTMLElement>('.city');
    if (!el || !city) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = new AbortController(), on = { signal: stop.signal, passive: true };
    const now = { x: 0, y: 0 }, lean = { x: 0, y: 0 }, pull = { x: 0, y: 0 };
    let frame = 0, held: { id: number; x: number; y: number } | null = null;

    const run = () => {
      const dx = lean.x + pull.x - now.x, dy = lean.y + pull.y - now.y, near = Math.abs(dx) + Math.abs(dy) < 0.2;
      const k = near ? 1 : held ? 0.4 : 0.1;
      now.x += dx * k; now.y += dy * k;
      city.style.transform = `translate3d(${now.x.toFixed(1)}px, ${now.y.toFixed(1)}px, 0)`;
      frame = near ? 0 : requestAnimationFrame(run);
    };
    const move = () => { frame ||= requestAnimationFrame(run); };

    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      const release = () => { held = null; delete el.dataset.held; };
      el.dataset.drag = '';
      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch' || e.button !== 0 || (e.target as Element).closest('.panel')) return;
        e.preventDefault(); // no text gets marked while dragging
        held = { id: e.pointerId, x: e.clientX - pull.x, y: e.clientY - pull.y };
        el.setPointerCapture(e.pointerId);
        el.dataset.held = '';
      }, { signal: stop.signal });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        if (held?.id === e.pointerId) {
          pull.x = clamp(e.clientX - held.x, PULL.x);
          pull.y = clamp(e.clientY - held.y, PULL.y);
        } else if (!calm) {
          const box = el.getBoundingClientRect();
          lean.x = ((e.clientX - box.left) / box.width - 0.5) * 2 * FOLLOW;
          lean.y = ((e.clientY - box.top) / box.height - 0.5) * 2 * FOLLOW;
        } else return;
        move();
      }, on);
      el.addEventListener('pointerup', release, on);
      el.addEventListener('pointercancel', release, on);
    } else if (!calm) {
      // Never call requestPermission: without it an iPhone sends no events and shows no question.
      // Do not test for it either: Chrome on Android has it too, and sends the events without it.
      let rest: { x: number; y: number } | null = null;
      let seen = true;
      const watch = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; });
      watch.observe(el);
      stop.signal.addEventListener('abort', () => watch.disconnect());
      window.addEventListener('deviceorientation', (e) => {
        if (!seen || e.beta === null || e.gamma === null) return;
        const turned = screen.orientation?.angle ?? 0;
        const [x, y] = turned === 90 ? [e.beta, -e.gamma] : turned === 270 ? [-e.beta, e.gamma] : [e.gamma, e.beta];
        // However the phone is held is its rest. The rest follows slowly, so a new way to hold it becomes normal.
        // A jump of the angles (at upright they turn over) starts again from there.
        if (!rest || Math.abs(x - rest.x) > 60 || Math.abs(y - rest.y) > 60) rest = { x, y };
        rest.x += (x - rest.x) * 0.01; rest.y += (y - rest.y) * 0.01;
        const to = { x: clamp((x - rest.x) * TILT.perDegree, TILT.most), y: clamp((y - rest.y) * TILT.perDegree, TILT.most) };
        if (Math.abs(to.x - lean.x) + Math.abs(to.y - lean.y) < 0.8) return; // the hand always trembles
        Object.assign(lean, to);
        move();
      }, on);
    }
    return () => { stop.abort(); cancelAnimationFrame(frame); delete el.dataset.drag; delete el.dataset.held; };
  }, [area]);
}
