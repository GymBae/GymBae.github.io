/**
 * confetti.js
 * A lightweight celebration burst using only transform/opacity animations.
 * Skipped entirely when the user prefers reduced motion.
 */
import { h, prefersReducedMotion } from '../utils.js';

export function celebrate({ count = 28, originY = 35 } = {}) {
  if (prefersReducedMotion()) return;
  const layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const dist = 90 + Math.random() * 140;
    const piece = h('i', {
      class: `confetti__piece c${i % 4}`,
      style: {
        top: `${originY}%`,
        '--dx': `${Math.cos(angle) * dist}px`,
        '--dy': `${Math.sin(angle) * dist - 60}px`,
        '--rot': `${Math.round(Math.random() * 720 - 360)}deg`,
        '--delay': `${Math.round(Math.random() * 120)}ms`,
      },
    });
    // CSS custom properties aren't applied by Object.assign(style), so set them explicitly.
    piece.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    piece.style.setProperty('--dy', `${Math.sin(angle) * dist - 60}px`);
    piece.style.setProperty('--rot', `${Math.round(Math.random() * 720 - 360)}deg`);
    piece.style.setProperty('--delay', `${Math.round(Math.random() * 120)}ms`);
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1600);
}
