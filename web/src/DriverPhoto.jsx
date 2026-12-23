// One picture that a driver takes or chooses, made small before it is sent.
import { useEffect, useState } from 'react';
import { shrink } from './media.jsx';

/** `photo`: { blob, url } or null. `onError`: gets the key of the words for a picture that cannot be used, or '' when a new one is chosen. */
export function usePhoto(onError) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const take = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same picture can be chosen again
    if (!file) return;
    onError('');
    try { const blob = await shrink(file, { longest: 1200 }); setPhoto({ blob, url: URL.createObjectURL(blob) }); } catch { onError('badPhoto'); }
  };
  return { photo, take };
}
export const PhotoPick = ({ of: { photo, take }, label, t }) => <label className="dr-no dr-photo">{photo ? <><img src={photo.url} alt="" />{t.otherPhoto}</> : label}<input type="file" accept="image/*" onChange={take} /></label>;
