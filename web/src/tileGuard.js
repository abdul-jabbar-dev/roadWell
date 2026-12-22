import L from 'leaflet';

// A screen needs a few hundred tiles at the very most. If Leaflet ever asks for far more (or for a
// non-number of them) its loading loop would freeze the tab, so skip that update and report why.
const MAX_TILES = 2000;
const update = L.GridLayer.prototype._update;

L.GridLayer.prototype._update = function (center) {
  const map = this._map;
  if (map && this._tileZoom !== undefined) {
    const at = center ?? map.getCenter();
    const range = this._pxBoundsToTileRange(this._getTiledPixelBounds(at));
    const count = (range.max.x - range.min.x + 1) * (range.max.y - range.min.y + 1);
    if (!(count <= MAX_TILES)) {
      console.error('[tileGuard] skipped map tiles', JSON.stringify({
        count, center: at, zoom: map.getZoom(), tileZoom: this._tileZoom, size: map.getSize(), range,
      }));
      return;
    }
  }
  return update.call(this, center);
};
