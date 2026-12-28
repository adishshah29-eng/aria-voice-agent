import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { createFilm } from './film.ts';
import { LAST } from './journey.ts';
import { TURN_ANGLE, TURNING } from './turn.ts';
import { createTurner } from './turner.ts';

gsap.registerPlugin(ScrollTrigger, SplitText);
ScrollTrigger.config({ ignoreMobileResize: true }); // A phone's address bar hiding is not a resize.

const root = document.documentElement;
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const shots = gsap.utils.toArray<HTMLElement>('.shot');

function animateWords() {
  shots.forEach((shot, i) => {
    const copy = shot.querySelector('.copy')!;
    const title = shot.querySelector('h1, h2')!;
    const rest = copy.querySelectorAll('p, .acts');
    const { lines } = SplitText.create(title, { type: 'lines', mask: 'lines', linesClass: 'line' });

    // Words rise into place: on load for the first screen, and with the scroll after that.
    const enter = gsap.timeline(
      i === 0 ? { delay: 0.2, defaults: { duration: 1.1, ease: 'expo.out' } } : { scrollTrigger: { trigger: shot, start: 'top 65%', end: 'top 8%', scrub: 0.5 } },
    );
    enter.from(lines, { yPercent: 110, stagger: 0.12 });
    enter.from(rest, { autoAlpha: 0, y: 28, stagger: 0.1 }, '<0.25');

    gsap.to(copy, {
      autoAlpha: 0,
      y: -50,
      ease: 'none',
      scrollTrigger: { trigger: shot, start: 'top -18%', end: 'top -58%', scrub: 0.5 },
    });
  });

  for (const page of gsap.utils.toArray<HTMLElement>('.page')) {
    const { lines } = SplitText.create(page.querySelector('h2')!, { type: 'lines', mask: 'lines', linesClass: 'line' });
    gsap.from(lines, { yPercent: 110, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: page, start: 'top 68%' } });
  }
  gsap.from('.shop li', {
    y: 44,
    autoAlpha: 0,
    duration: 0.9,
    ease: 'power3.out',
    stagger: 0.08,
    scrollTrigger: { trigger: '.shop ul', start: 'top 82%' },
  });
}

// On a computer, the product itself floats beside the price list and turns with the pointer.
function showProducts() {
  const peek = find('.peek');
  const list = find('.shop ul');
  const turner = createTurner(find<HTMLCanvasElement>('.peek canvas'));
  const pose = { turn: 0 };
  const turnTo = gsap.quickTo(pose, 'turn', { duration: 1, ease: 'power3', onUpdate: () => turner.turnTo(pose.turn) });
  const moveX = gsap.quickTo(peek, 'x', { duration: 0.8, ease: 'power3' });
  const moveY = gsap.quickTo(peek, 'y', { duration: 0.8, ease: 'power3' });
  const listening = new AbortController();
  const { signal } = listening;
  let row = -1;

  const follow = (event: PointerEvent) => {
    const across = event.clientX / innerWidth - 0.5; // -0.5 at the left edge, 0.5 at the right.
    turnTo(across * 2 * TURN_ANGLE);
    // It stays in the free space between the names and the prices.
    moveX(innerWidth * 0.74 + across * 50);
    moveY(Math.min(event.clientY, innerHeight - peek.offsetHeight * 0.47)); // Never cut off at the bottom.
  };
  gsap.set(peek, { xPercent: -50, yPercent: -55, x: innerWidth * 0.74, y: innerHeight / 2, scale: 0.85 });
  list.addEventListener('pointermove', follow, { signal });
  list.addEventListener('pointerover', (event) => {
    const next = [...list.children].findIndex((item) => item.contains(event.target as Node));
    const name = TURNING[next];
    if (!name || next === row) return;
    // A new product swings in from the side the pointer came from.
    const swing = next > row ? -TURN_ANGLE : TURN_ANGLE;
    row = next;
    turner.choose(name);
    turnTo((event.clientX / innerWidth - 0.5) * 2 * TURN_ANGLE, swing);
    gsap.fromTo(peek, { scale: 0.88 }, { scale: 1, duration: 0.7, ease: 'back.out(1.6)' });
  }, { signal });
  list.addEventListener('pointerenter', () => gsap.to(peek, { autoAlpha: 1, duration: 0.3 }), { signal });
  list.addEventListener('pointerleave', () => {
    row = -1;
    gsap.to(peek, { autoAlpha: 0, duration: 0.3 });
  }, { signal });
  // Starts downloading a little before the list comes into view.
  ScrollTrigger.create({ trigger: list, start: 'top 250%', once: true, onEnter: () => void turner.load() });
  return () => {
    listening.abort();
    turner.destroy();
  };
}

await document.fonts.ready; // Lines can only be split once the real letters are in.

// Once the shop reaches the top, the header sits on plain paper.
ScrollTrigger.create({ trigger: '.shop', start: 'top 12%', end: 'max', toggleClass: { targets: root, className: 'solid' } });

gsap.matchMedia().add(
  {
    portrait: '(max-width: 820px), (max-aspect-ratio: 9/10)',
    landscape: '(min-width: 821px) and (min-aspect-ratio: 9/10)',
    calm: '(prefers-reduced-motion: reduce)',
    pointer: '(hover: hover) and (pointer: fine) and (min-width: 1100px)',
  },
  ({ conditions }) => {
    const calm = conditions?.calm ?? false;
    const film = createFilm(find<HTMLCanvasElement>('.scene'), conditions?.portrait ? 'portrait' : 'landscape');
    const camera = { p: 0 };
    const update = () => {
      // People who ask for less motion see still pictures, one per product.
      const p = calm ? Math.round(camera.p) : camera.p;
      film.show(p);
      root.classList.toggle('dark', p > 4.45); // Night: the words turn light.
    };
    gsap.to(camera, {
      p: LAST,
      ease: 'none',
      onUpdate: update,
      scrollTrigger: { trigger: shots[0], start: 'top top', endTrigger: shots[LAST], end: 'top top', scrub: calm ? true : 0.9 },
    });
    update();
    if (!calm) animateWords();
    const hideProducts = conditions?.pointer && !calm ? showProducts() : undefined;
    return () => {
      film.destroy();
      hideProducts?.();
    };
  },
);
