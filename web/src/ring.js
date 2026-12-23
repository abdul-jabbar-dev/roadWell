/** Two short tones and a shake. A browser may refuse sound; what is on the screen stays. */
export function ring() {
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
