/* Called only for a real image, before assigning photo.src. No preset DOM is replaced. */
function fitMuseumPhoto(piece, frame, photo) {
  'use strict';
  const orientations = ['ftm-photo-portrait', 'ftm-photo-landscape', 'ftm-photo-square'];
  function restore() {
    piece.classList.remove('ftm-photo-ready', ...orientations);
    frame.classList.remove('ftm-photo-window');
    frame.style.removeProperty('--ftm-photo-ratio');
    photo.classList.remove('ftm-photo-original');
    // The existing backdrop, tape and captions remain available for the fallback.
    photo.remove();
  }
  function loaded() {
    const width = photo.naturalWidth;
    const height = photo.naturalHeight;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      failed();
      return;
    }
    const ratio = width / height;
    const orientation = ratio < 0.95 ? 'portrait' : ratio > 1.05 ? 'landscape' : 'square';
    piece.classList.remove(...orientations);
    frame.style.setProperty('--ftm-photo-ratio', width + ' / ' + height);
    frame.classList.add('ftm-photo-window');
    photo.classList.add('ftm-photo-original');
    piece.classList.add('ftm-photo-ready', 'ftm-photo-' + orientation);
  }
  function failed() {
    photo.removeEventListener('load', loaded);
    photo.removeEventListener('error', failed);
    restore();
  }
  photo.addEventListener('load', loaded);
  photo.addEventListener('error', failed);
}
