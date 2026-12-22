import { useEffect, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import { measure, motion } from './line.js';

/**
 * A vehicle that drives to each new position, along `path` where it can, and turns smoothly.
 * Each drive lasts as long as the gap between positions, so it never stops and starts.
 * The icon's <svg> is turned directly, so turning does not rebuild the icon.
 */
export default function AnimatedMarker({ position, heading = 0, path, icon, children, ...props }) {
  const [initial] = useState(position);
  const marker = useRef(null);
  const shown = useRef({ lat: position[0], lng: position[1], heading });
  const last = useRef(0);
  const road = useRef({ path: null, line: [], cum: [] });
  const [lat, lng] = position;
  const turn = () => {
    const svg = marker.current?.getElement()?.querySelector('svg');
    if (svg) svg.style.transform = `rotate(${shown.current.heading}deg)`;
  };

  useEffect(turn, [icon]); // a new icon starts unturned

  useEffect(() => {
    const m = marker.current;
    if (!m) return;
    const began = performance.now();
    const duration = Math.min(2500, Math.max(600, began - last.current));
    last.current = began;
    if (road.current.path !== path) road.current = { path, line: path ?? [], cum: path ? measure(path) : [] };
    const at = motion(shown.current, { lat, lng, heading }, road.current.line, road.current.cum);
    let frame;
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - began) / duration));
      shown.current = at(k);
      m.setLatLng([shown.current.lat, shown.current.lng]);
      turn();
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [lat, lng, heading, path]);

  return <Marker ref={marker} position={initial} icon={icon} {...props}>{children}</Marker>;
}
