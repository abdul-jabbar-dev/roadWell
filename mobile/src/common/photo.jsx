// One picture that a driver takes or chooses, made small before it is sent: a photo of a new phone has 5 MB, this one 200 KB.
import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Btn, Hint, useWords } from './ui.jsx';
import { SERVER, token } from './api.js';

const drop = (uri) => { try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* it is in the cache: Android clears that */ } };
/** The new small file. `square`: cut out of the middle, for a face. */
export async function shrink({ uri, width, height }, { longest = 1200, square = false } = {}) {
  const work = ImageManipulator.manipulate(uri);
  if (square) { const side = Math.min(width, height); work.crop({ originX: Math.round((width - side) / 2), originY: Math.round((height - side) / 2), width: side, height: side }).resize({ width: Math.min(side, longest) }); }
  else if (Math.max(width, height) > longest) work.resize(width > height ? { width: longest } : { height: longest });
  const image = await work.renderAsync();
  try { return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 })).uri; } finally { image.release(); work.release(); }
}
/** Opens the camera or the gallery. The small picture's file, or null when nothing was chosen. Errors carry a `key`. */
export async function pick(from, options) {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw Object.assign(new Error('No camera'), { key: 'noCamera' });
  const r = await (from === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: ['images'], quality: 1, exif: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const { uri } = r.assets[0], copy = from === 'camera' || uri.startsWith(Paths.cache.uri); // a chosen one is copied for us, in full size
  try { return await shrink(r.assets[0], options); } catch { throw Object.assign(new Error('Bad picture'), { key: 'badPhoto' }); } finally { if (copy) drop(uri); }
}

/** `uri`: the picture, or null. `take('camera' | 'gallery')`. The file goes when the form does. */
export function usePhoto(onError) {
  const [uri, setUri] = useState(null), now = useRef(null);
  const put = (next) => { if (now.current) drop(now.current); now.current = next; setUri(next); };
  useEffect(() => () => { if (now.current) drop(now.current); }, []);
  return { uri, take: async (from) => { onError(''); try { const next = await pick(from); if (next) put(next); } catch (e) { onError(e.key ?? 'badPhoto'); } } };
}
export function PhotoPick({ of: { uri, take }, disabled }) {
  const t = useWords();
  return (
    <View style={{ gap: 8 }}>
      <Hint>{t.photo}</Hint>
      {uri && <Image source={{ uri }} resizeMode="contain" style={{ height: 170, borderRadius: 10 }} />}
      <View style={{ flexDirection: 'row', gap: 8 }}><Btn small kind="plain" icon="camera" label={t.camera} disabled={disabled} onPress={() => take('camera')} style={{ flex: 1 }} /><Btn small kind="plain" icon="image-outline" label={t.gallery} disabled={disabled} onPress={() => take('gallery')} style={{ flex: 1 }} /></View>
    </View>
  );
}
/** A private picture of the server. The phone's own picture memory keeps it, not this app. */
export function ServerPicture({ path, style, fallback = null, ...rest }) {
  const [source, setSource] = useState(null), [bad, setBad] = useState(false);
  useEffect(() => {
    let mine = true;
    setSource(null); setBad(false);
    if (path) token().then((pass) => mine && setSource({ uri: `${SERVER}/api${path}`, headers: { Authorization: `Bearer ${pass}` } }), () => {});
    return () => { mine = false; };
  }, [path]);
  if (!source || bad) return fallback;
  return <Image source={source} resizeMethod="resize" onError={() => setBad(true)} style={style} {...rest} />;
}
