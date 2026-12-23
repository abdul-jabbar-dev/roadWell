// What the office wants to tell a driver on the road: over everything else, with a sound, and one button.
import { useEffect } from 'react';

const RINGS = 6, EVERY_MS = 4000; // then it only stays on the screen

/** Two short tones. A browser may refuse sound; the phone still shakes and the message stays. */
function ring() {
  navigator.vibrate?.([400, 150, 400]);
  try {
    const audio = new AudioContext(), tone = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime;
    tone.connect(volume).connect(audio.destination);
    tone.frequency.setValueAtTime(880, at);
    tone.frequency.setValueAtTime(1175, at + 0.25);
    volume.gain.value = 0.4;
    tone.start(at);
    tone.stop(at + 0.5);
    tone.onended = () => audio.close();
  } catch { /* no sound here */ }
}

/** `list`: messages that wait, oldest first. `onRead(message)`: the driver has seen it. */
export default function OfficeMessage({ list, t, onRead }) {
  const m = list[0], id = m?.id;
  useEffect(() => {
    if (!id) return undefined;
    let left = RINGS - 1;
    ring();
    const again = setInterval(() => { if (left-- > 0) ring(); else clearInterval(again); }, EVERY_MS);
    return () => clearInterval(again);
  }, [id]);
  if (!m) return null;
  return (
    <div className="office-call">
      <div role="alertdialog" aria-modal="true" aria-labelledby="office-text">
        <span aria-hidden="true">{m.kind === 'poke' ? '🔔' : '💬'}</span>
        {m.kind === 'text' && <small>{t.fromOffice}</small>}
        <strong id="office-text">{m.text ?? t.poke}</strong>
        {m.kind === 'poke' && <p>{t.pokeMore}</p>}
        <button className="go-button" autoFocus onClick={() => onRead(m)}>{t.gotIt}</button>
      </div>
    </div>
  );
}
