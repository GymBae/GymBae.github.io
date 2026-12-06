/**
 * chart.js
 * Minimal inline-SVG line chart (no libraries). Colors come from CSS variables,
 * so it follows the active theme.
 */
import { fmtNum } from '../utils.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

/** Round the max up to a "nice" number for the y-axis. */
function niceMax(v) {
  if (v <= 0) return 10;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

/**
 * @param {Array<{x:number, y:number}>} points  x = timestamp
 * @param {object} o  { label, unit, id, variant: 'primary'|'accent' }
 */
export function lineChart(points, { label = '', unit = '', id = 'c', variant = 'primary' } = {}) {
  const W = 340, H = 190, P = { t: 14, r: 14, b: 28, l: 44 };
  const iw = W - P.l - P.r;
  const ih = H - P.t - P.b;
  const maxY = niceMax(Math.max(...points.map((p) => p.y), 0) * 1.1);
  const n = points.length;
  const xAt = (i) => P.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1));
  const yAt = (v) => P.t + ih - (v / maxY) * ih;

  const first = points[0];
  const last = points[n - 1];
  const best = Math.max(...points.map((p) => p.y));
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H}`, class: `chart chart--${variant}`, role: 'img',
    'aria-label': `${label}: ${n} sessions, latest ${fmtNum(last.y)} ${unit}, best ${fmtNum(best)} ${unit}.`,
  });

  // gradient fill under the line
  const defs = s('defs');
  const grad = s('linearGradient', { id: `g-${id}`, x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(s('stop', { offset: '0%', class: 'chart__stop-a' }), s('stop', { offset: '100%', class: 'chart__stop-b' }));
  defs.append(grad);
  svg.append(defs);

  // grid + y labels
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    const y = yAt(v);
    svg.append(s('line', { x1: P.l, x2: W - P.r, y1: y, y2: y, class: 'chart__grid' }));
    const t = s('text', { x: P.l - 6, y: y + 4, 'text-anchor': 'end', class: 'chart__label' });
    t.textContent = v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : fmtNum(v, 1);
    svg.append(t);
  }

  // x labels (first & last date)
  const dateLabel = (ts) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const xl = s('text', { x: xAt(0), y: H - 8, 'text-anchor': n === 1 ? 'middle' : 'start', class: 'chart__label' });
  xl.textContent = dateLabel(first.x);
  svg.append(xl);
  if (n > 1) {
    const xr = s('text', { x: xAt(n - 1), y: H - 8, 'text-anchor': 'end', class: 'chart__label' });
    xr.textContent = dateLabel(last.x);
    svg.append(xr);
  }

  if (n > 1) {
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.y).toFixed(1)}`).join(' ');
    const area = `${line} L${xAt(n - 1).toFixed(1)},${yAt(0)} L${xAt(0).toFixed(1)},${yAt(0)} Z`;
    svg.append(s('path', { d: area, class: 'chart__area', fill: `url(#g-${id})` }));
    svg.append(s('path', { d: line, class: 'chart__line', pathLength: 1 }));
  }

  points.forEach((p, i) => {
    const dot = s('circle', { cx: xAt(i), cy: yAt(p.y), r: n > 20 ? 2.5 : 4, class: `chart__dot${p.y === best ? ' is-best' : ''}` });
    const title = s('title');
    title.textContent = `${dateLabel(p.x)}: ${fmtNum(p.y)} ${unit}`;
    dot.append(title);
    svg.append(dot);
  });

  return svg;
}
