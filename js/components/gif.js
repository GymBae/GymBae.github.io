/**
 * gif.js
 * GIF thumbnail with loading state, a graceful fallback icon when the GIF
 * can't be loaded, and tap-to-enlarge.
 */
import { h } from '../utils.js';
import { icon } from './icons.js';
import { resolveGifSrc } from '../gifstore.js';
import { lightbox } from './modal.js';

/**
 * @param {object|null} gif   { type, value } or null
 * @param {object} [o]
 * @param {'sm'|'md'|'lg'|'xl'} [o.size]
 * @param {string} [o.alt]
 * @param {boolean} [o.enlarge=true]  tap opens the lightbox
 */
export function gifThumb(gif, { size = 'md', alt = 'Exercise demonstration', enlarge = true } = {}) {
  const interactive = enlarge && !!gif;
  const box = h(interactive ? 'button' : 'div', {
    class: `gif-box gif-box--${size}`,
    type: interactive ? 'button' : null,
    'aria-label': interactive ? `Enlarge: ${alt}` : null,
  });

  if (!gif) {
    box.classList.add('is-empty');
    box.append(icon('dumbbell'));
    return box;
  }

  box.classList.add('is-loading');
  box.append(icon('image'));

  const fail = () => {
    box.classList.remove('is-loading');
    box.classList.add('is-broken');
    box.replaceChildren(icon('imageOff'), h('span', { class: 'gif-box__msg' }, 'GIF unavailable'));
    box.onclick = null;
    if (interactive) {
      box.disabled = true;
      box.setAttribute('aria-label', `${alt} (GIF could not be loaded)`);
    }
  };

  resolveGifSrc(gif)
    .then((src) => {
      if (!src) { fail(); return; }
      const img = h('img', { alt: interactive ? '' : alt, decoding: 'async', draggable: 'false' });
      img.onload = () => box.classList.remove('is-loading');
      img.onerror = fail;
      img.src = src;
      box.replaceChildren(img);
      if (interactive) box.onclick = (e) => { e.stopPropagation(); lightbox(src, alt); };
    })
    .catch(fail);

  return box;
}
