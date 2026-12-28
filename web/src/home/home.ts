import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { createFilm } from './film.ts';
import { LAST, minutesAt } from './journey.ts';

gsap.registerPlugin(ScrollTrigger, SplitText);
ScrollTrigger.config({ ignoreMobileResize: true }); // A phone's address bar hiding is not a resize.

const root = document.documentElement;
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const shots = gsap.utils.toArray<HTMLElement>('.shot');
const hours = gsap.utils.toArray<HTMLElement>('.day a');
const clock = find('.day time');
const moveMarker = gsap.quickSetter('.day i', 'scaleX');

function timeOfDay(minutes: number) {
  const rounded = Math.round(minutes / 5) * 5;
  const hour = ((Math.floor(rounded / 60) + 11) % 12) + 1;
  return `${hour}:${String(rounded % 60).padStart(2, '0')} ${rounded < 720 ? 'am' : 'pm'}`;
}

// Runs whenever the camera moves, so the clock and colours always match the picture.
let shownTime = '';
let shownStop = -1;
function showHour(p: number) {
  root.classList.toggle('dark', p > 4.45); // Night: the words turn light.
  moveMarker(Math.min(1, (p + 0.5) / LAST));
  const time = timeOfDay(minutesAt(p));
  if (time !== shownTime) clock.textContent = shownTime = time;
  const stop = Math.round(p);
  if (stop === shownStop) return;
  shownStop = stop;
  hours.forEach((link, i) => {
    if (i === stop) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

function animateWords() {
  shots.forEach((shot, i) => {
    const copy = shot.querySelector('.copy')!;
    const title = shot.querySelector('h1, h2')!;
    const rest = copy.querySelectorAll('p, .acts');
    const { lines } = SplitText.create(title, { type: 'lines', mask: 'lines', linesClass: 'line' });

    // Words rise into place: on load for the first screen, and with the scroll after that.
    const enter = gsap.timeline(
      i === 0 ? { delay: 0.2, defaults: { duration: 1.1, ease: 'expo.out' } } : { scrollTrigger: { trigger: shot, start: 'top 62%', end: 'top 8%', scrub: 0.4 } },
    );
    enter.from(lines, { yPercent: 110, stagger: 0.12 });
    enter.from(rest, { autoAlpha: 0, y: 28, stagger: 0.1 }, '<0.25');

    gsap.to(copy, {
      autoAlpha: 0,
      y: 80, // Holds the words back a little, so they fade before they reach the logo.
      ease: 'none',
      scrollTrigger: { trigger: shot, start: 'top -5%', end: 'top -32%', scrub: 0.3 },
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

// On a computer, a picture of the product follows the pointer along the price list,
// in the free space between the names and the prices.
function followPointer() {
  const peek = find('.peek');
  const pictures = gsap.utils.toArray<HTMLElement>('.peek img');
  const list = find('.shop ul');
  const x = gsap.quickTo(peek, 'x', { duration: 0.6, ease: 'power3' });
  const y = gsap.quickTo(peek, 'y', { duration: 0.6, ease: 'power3' });
  const move = (event: PointerEvent) => {
    x(innerWidth * 0.74 + (event.clientX / innerWidth - 0.5) * 70);
    y(event.clientY);
  };
  const show = () => gsap.to(peek, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'power3.out' });
  const hide = () => gsap.to(peek, { autoAlpha: 0, scale: 0.9, duration: 0.3 });
  const choose = (event: PointerEvent) => {
    const row = [...list.children].findIndex((item) => item.contains(event.target as Node));
    if (row >= 0) pictures.forEach((picture, i) => picture.classList.toggle('chosen', i === row));
  };
  gsap.set(peek, { xPercent: -50, yPercent: -50, scale: 0.9 });
  list.addEventListener('pointermove', move);
  list.addEventListener('pointerover', choose);
  list.addEventListener('pointerenter', show);
  list.addEventListener('pointerleave', hide);
  return () => {
    list.removeEventListener('pointermove', move);
    list.removeEventListener('pointerover', choose);
    list.removeEventListener('pointerenter', show);
    list.removeEventListener('pointerleave', hide);
  };
}

await document.fonts.ready; // Lines can only be split once the real letters are in.

// The timeline belongs to the journey, so it leaves as soon as the shop starts to appear.
ScrollTrigger.create({ trigger: '.shop', start: 'top 99%', end: 'max', toggleClass: { targets: root, className: 'journey-over' } });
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
      showHour(p);
    };
    gsap.to(camera, {
      p: LAST,
      ease: 'none',
      onUpdate: update,
      scrollTrigger: { trigger: shots[0], start: 'top top', endTrigger: shots[LAST], end: 'top top', scrub: calm ? true : 0.6 },
    });
    update();
    if (!calm) animateWords();
    const stopFollowing = conditions?.pointer && !calm ? followPointer() : undefined;
    return () => {
      film.destroy();
      stopFollowing?.();
    };
  },
);
