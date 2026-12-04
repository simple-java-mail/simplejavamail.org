import { eldritchify, inkClusters } from './eldritchify.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const canFadeCoda = typeof CSS.registerProperty === 'function' &&
  CSS.supports('color', 'color-mix(in srgb, black, white)');
const phaseChaos: Readonly<Record<string, number>> = {
  dream: 0,
  intrusion: 2,
  fixation: 4,
  watched: 8,
  'missing-time': 16,
  lucid: 0,
  fracture: 32,
  dispatch: 64,
  revelation: 0,
};
const openingInkMarks = ['\u0302', '\u0303', '\u0304', '\u030C'];
type InkClusters = ReturnType<typeof inkClusters>;
const paintedGlyphs = new WeakMap<HTMLElement, { signature: string; layout: string; clusters: InkClusters }>();
let inkFontReady = false;
let layoutRevision = 0;
let frame = 0;

function markText(text: string, chaos: number): string {
  if (chaos === phaseChaos.intrusion) {
    // Give each word a visible accent so it reads as part of the whisper.
    return text.replace(/\S+/gu, word => {
      const accent = openingInkMarks[Math.floor(Math.random() * openingInkMarks.length)];
      return word.replace(/\p{L}/u, letter => letter + accent);
    });
  }
  if (chaos > 4) {
    const marked = eldritchify(text, chaos);
    if (marked !== text) return marked;
  }
  // Keep the remaining low-intensity marks on one letter.
  const marks = chaos === 4 ? 2 : 1;
  return text.replace(/\p{L}/u, letter => eldritchify(letter, 100).slice(0, letter.length + marks));
}

function drawInk(node: HTMLElement, layer: HTMLElement, bounds: DOMRect, clusters: InkClusters): void {
  // Ranges use viewport coordinates. Convert their centres back into the note's
  // coordinate system so the marks also follow rotated handwriting.
  const transform = new DOMMatrix();
  for (let parent: HTMLElement | null = node; parent; parent = parent.parentElement) {
    const value = getComputedStyle(parent).transform;
    if (value !== 'none') transform.preMultiplySelf(new DOMMatrix(value));
  }
  const toLocal = transform.inverse();
  const range = document.createRange();
  const source = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const strokes = document.createDocumentFragment();
  let index = 0;
  for (let textNode = source.nextNode(); textNode; textNode = source.nextNode()) {
    for (const match of (textNode.textContent ?? '').matchAll(/\P{M}/gu)) {
      const cluster = clusters[index++];
      if (!cluster?.ink) continue;
      range.setStart(textNode, match.index);
      range.setEnd(textNode, match.index + cluster.letter.length);
      const letter = range.getBoundingClientRect();
      if (!letter.width) continue;
      const offset = new DOMPoint(
        letter.left + letter.width / 2 - (bounds.left + bounds.width / 2),
        letter.top + letter.height / 2 - (bounds.top + bounds.height / 2), 0, 0,
      ).matrixTransform(toLocal);
      const stroke = document.createElement('span');
      stroke.style.left = `calc(50% + ${offset.x.toFixed(2)}px)`;
      stroke.style.top = `calc(50% + ${offset.y.toFixed(2)}px)`;
      stroke.dataset.eldritchInk = cluster.ink;
      strokes.append(stroke);
    }
  }
  layer.replaceChildren(strokes);
}

function paintWords(article: Element, reduced: boolean): void {
  let phase = phaseChaos.dream;
  for (const node of article.querySelectorAll<HTMLElement>('[data-eldritch-phase], [data-eldritch-word]')) {
    if (node.dataset.eldritchPhase) {
      phase = phaseChaos[node.dataset.eldritchPhase] ?? phaseChaos.dream;
      continue;
    }

    const bounds = node.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) continue;
    let glyph = node.querySelector<HTMLElement>(':scope > .journal-eldritch-glyph');
    node.toggleAttribute('data-eldritch-amber', phase >= phaseChaos.watched);
    if (!phase || !inkFontReady) {
      glyph?.remove();
      continue;
    }
    if (!glyph) {
      glyph = document.createElement('span');
      glyph.className = 'journal-eldritch-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      node.append(glyph);
    }

    const intensity = node.closest('.journal-eldritch-impact') ? 90 : phase;
    const chaos = reduced ? Math.min(intensity, 4) : intensity;
    const text = node.textContent ?? '';
    const signature = `${chaos}:${text}`;
    const layout = `${layoutRevision}:${node.offsetWidth}x${node.offsetHeight}`;
    const previous = paintedGlyphs.get(glyph);
    if (previous?.signature === signature && previous.layout === layout) continue;
    const clusters = previous?.signature === signature ? previous.clusters : inkClusters(markText(text, chaos));
    drawInk(node, glyph, bounds, clusters);
    paintedGlyphs.set(glyph, { signature, layout, clusters });
  }
}

function paint(): void {
  frame = 0;
  const article = document.querySelector('#journal-article');
  const backdrop = article?.closest('.journal-article-lovecraftian')?.querySelector('.journal-eldritch-backdrop');
  if (!article || !backdrop) return;
  const viewport = backdrop.getBoundingClientRect();
  if (!viewport.height) return;
  const root = document.documentElement;

  const view = article.getBoundingClientRect();
  const clear = article.querySelector('[data-eldritch-clear]');
  const boundary = clear?.getBoundingClientRect().top ?? view.bottom;
  const viewportHeight = viewport.height;
  const readingLine = viewport.top + viewportHeight * 0.52;
  const depth = Math.max(0, Math.min(1,
    (readingLine - view.top) / Math.max(1, boundary - view.top - viewportHeight * 0.48),
  ));
  const reduced = reducedMotion.matches;
  const clearingStart = viewport.top + viewportHeight * 0.22;
  const clearing = Math.max(0, Math.min(1, (boundary - clearingStart) / (viewportHeight * 0.3)));
  const opacity = reduced
    ? (boundary <= readingLine ? 0 : 0.028)
    : (0.004 + 0.078 * depth ** 1.55) * clearing;
  root.style.setProperty('--eldritch-opacity', String(opacity));

  const fadeCoda = Boolean(clear) && canFadeCoda && !reduced;
  root.toggleAttribute('data-eldritch-coda-fade', fadeCoda);
  if (fadeCoda) root.style.setProperty('--eldritch-coda-blend', `${100 * (1 - clearing)}%`);

  const callback = article.querySelector('.journal-eldritch-impact [data-eldritch-word]');
  const revelation = article.querySelector('[data-eldritch-phase="revelation"]');
  let eyeGlow = 0;
  if (callback && revelation) {
    const start = callback.getBoundingClientRect().top;
    const end = revelation.getBoundingClientRect().top;
    const progress = Math.max(0, Math.min(1, (readingLine - start) / Math.max(1, end - start)));
    eyeGlow = reduced
      ? (progress === 1 && boundary > readingLine ? 0.24 : 0)
      : 0.325 * progress ** 1.6 * clearing;
  }
  root.style.setProperty('--eldritch-eye-glow', String(eyeGlow));

  paintWords(article, reduced);
}

function schedulePaint(): void {
  if (!frame) frame = requestAnimationFrame(paint);
}

function refreshLayout(): void {
  layoutRevision++;
  schedulePaint();
}

async function loadInkFont(): Promise<void> {
  try {
    const faces = await document.fonts.load('16px "SJM Eldritch Ink"', 'xH');
    inkFontReady = faces.some(face => face.status === 'loaded');
    if (inkFontReady) refreshLayout();
  } catch {
    // The original poem stays readable if its decorative font is unavailable.
  }
}

window.addEventListener('scroll', schedulePaint, { passive: true });
window.addEventListener('resize', refreshLayout, { passive: true });
document.fonts.addEventListener('loadingdone', refreshLayout);
document.addEventListener('site-theme-change', refreshLayout);
document.addEventListener('toggle', schedulePaint, true);
reducedMotion.addEventListener('change', schedulePaint);
void loadInkFont();
schedulePaint();

export {};
