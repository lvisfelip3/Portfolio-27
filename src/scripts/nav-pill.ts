/**
 * Header nav: marks the section in view and moves one pill between the items.
 *
 * The pill is a spring with inertia. Its stiffness ramps up from zero when it sets off, so it
 * leaves lazily and then accelerates; it is under-damped, so it runs past the item and settles
 * back, like a bubble. A spring pulls in proportion to the distance, so a jump across several
 * items accelerates harder and overshoots further than a step to the neighbour. While it moves
 * it stretches along the motion and flattens a little.
 *
 * The blueprint side reads the same simulation: two strings under the island's width dimension
 * (route; peak speed and overshoot), shown only while the pill moves. Reduced motion: the pill jumps, no readout.
 */

/** Spring stiffness at full strength (s⁻²). */
const K = 170;
/** Damping ratio: under 1 overshoots. 0.52 runs about 15% past the target. */
const ZETA = 0.52;
/** Seconds for the stiffness to ramp from 0 to K: the lazy start. */
const RAMP = 0.26;
/** Readout lingers this long after the pill rests, then fades. */
const LINGER = 900;

const header = document.querySelector<HTMLElement>('[data-site-header]');
const nav = header?.querySelector<HTMLElement>('[data-nav]');
const pill = nav?.querySelector<HTMLElement>('[data-pill]');
const copy = pill?.querySelector<HTMLElement>('[data-pill-copy]');
const info = header?.querySelector<HTMLElement>('[data-pill-info]');

if (header && nav && pill && copy) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const sections = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  const labels = [...copy.children] as HTMLElement[];
  const lines = [...(info?.querySelectorAll<HTMLElement>('[data-pill-line]') ?? [])];

  const s = {
    on: -1, // index of the current item, -1 for none
    from: -1,
    x: 0, w: 0, vx: 0, vw: 0, ax: 0,
    t0: 0, x0: 0,
    peakV: 0, over: 0,
    moving: false,
  };
  let raf = 0;
  let last = 0;
  let hideTimer = 0;

  const box = (i: number) => {
    const a = links[i];
    return { x: a.offsetLeft, w: a.offsetWidth, y: a.offsetTop, h: a.offsetHeight };
  };

  // The inverse-colour labels sit exactly over the real ones.
  const placeCopy = () => {
    copy.style.width = `${nav.offsetWidth}px`;
    labels.forEach((el, i) => {
      const b = box(i);
      el.style.left = `${b.x}px`;
      el.style.width = `${b.w}px`;
      el.style.top = `${b.y}px`;
      el.style.height = `${b.h}px`;
    });
  };

  const render = () => {
    const b = s.on >= 0 ? box(s.on) : { y: 0, h: 44 };
    const sp = Math.abs(s.vx);
    // Bubble: stretched along the motion, a little flatter, the leading edge first.
    const stretch = Math.min(sp * 0.028, 30);
    const flat = Math.min(sp / 9000, 0.16) * b.h;
    const lead = s.vx > 0 ? 0 : stretch;
    const h = b.h - flat;
    pill.style.setProperty('--px', `${(s.x - lead).toFixed(2)}px`);
    pill.style.setProperty('--py', `${(b.y + flat / 2).toFixed(2)}px`);
    pill.style.setProperty('--pw', `${(s.w + stretch).toFixed(2)}px`);
    pill.style.setProperty('--ph', `${h.toFixed(2)}px`);
  };

  const n0 = (v: number) => Math.round(v).toString();
  // Two short strings: where it goes, and how hard it got there (peaks, so they read after it stops too).
  const readout = () => {
    if (!lines.length || s.on < 0) return;
    const hops = s.from >= 0 ? Math.abs(s.on - s.from) : 0;
    const from = s.from >= 0 ? links[s.from].textContent : '·';
    const text = [
      `${from} → ${links[s.on].textContent} · ${hops} item${hops === 1 ? '' : 's'}`,
      `v ${n0(s.peakV)} px/s · overshoot ${n0(s.over)} px`,
    ];
    lines.forEach((el, i) => { if (el.textContent !== text[i]) el.textContent = text[i]; });
  };

  const showInfo = (live: boolean) => {
    if (!info) return;
    clearTimeout(hideTimer);
    if (live) info.setAttribute('data-live', '');
    else hideTimer = window.setTimeout(() => info.removeAttribute('data-live'), LINGER);
  };

  const step = (now: number) => {
    raf = 0;
    if (s.on < 0) return;
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const t = box(s.on);
    const age = (now - s.t0) / 1000;
    const k = K * Math.min(1, (age / RAMP) ** 2);
    const c = 2 * ZETA * Math.sqrt(k);

    s.ax = k * (t.x - s.x) - c * s.vx;
    const aw = k * (t.w - s.w) - c * s.vw;
    s.vx += s.ax * dt;
    s.vw += aw * dt;
    s.x += s.vx * dt;
    s.w += s.vw * dt;

    s.peakV = Math.max(s.peakV, Math.abs(s.vx));
    const past = (s.x - t.x) * Math.sign(t.x - s.x0);
    if (past > s.over) s.over = past;

    const rest = k === K && Math.abs(t.x - s.x) < 0.3 && Math.abs(s.vx) < 4 && Math.abs(t.w - s.w) < 0.3 && Math.abs(s.vw) < 4;
    if (rest) {
      s.x = t.x; s.w = t.w; s.vx = 0; s.vw = 0; s.ax = 0;
      s.moving = false;
      render();
      readout();
      showInfo(false);
      return;
    }
    render();
    readout();
    raf = requestAnimationFrame(step);
  };

  const snap = () => {
    if (s.on < 0) return;
    const b = box(s.on);
    s.x = b.x; s.w = b.w; s.vx = 0; s.vw = 0;
    render();
  };

  const go = (i: number) => {
    if (i === s.on) return;
    links.forEach((a, j) => (j === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));

    if (i < 0) {
      // Out of the nav's sections (the hero): fade out where it is.
      s.on = -1;
      s.moving = false;
      cancelAnimationFrame(raf);
      raf = 0;
      pill.removeAttribute('data-on');
      showInfo(false);
      return;
    }

    const wasOn = s.on >= 0 && pill.hasAttribute('data-on');
    s.from = s.on;
    s.on = i;

    if (!wasOn || reduce) {
      // Appear in place with a small pop.
      snap();
      pill.setAttribute('data-on', '');
      if (!wasOn && !reduce) {
        pill.removeAttribute('data-enter');
        void pill.offsetWidth;
        pill.setAttribute('data-enter', '');
      }
      return;
    }

    // Set off. A pill already moving fast keeps its momentum; one at rest starts lazily.
    const now = performance.now();
    if (!s.moving || Math.abs(s.vx) < 60) s.t0 = now;
    s.x0 = s.x;
    s.peakV = 0; s.over = 0;
    s.moving = true;
    showInfo(true);
    if (!raf) {
      last = now;
      raf = requestAnimationFrame(step);
    }
  };
  pill.addEventListener('animationend', () => pill.removeAttribute('data-enter'));

  // Scroll spy: the last section whose top has passed a line 30% down the view below the header.
  // At the very bottom the last item wins (a short last section can never reach the line).
  let lock = false;
  let lockTimer = 0;
  let spyRaf = 0;
  const spy = () => {
    spyRaf = 0;
    if (lock) return;
    const line = header.offsetHeight + innerHeight * 0.3;
    let on = -1;
    sections.forEach((sec, i) => { if (sec && sec.getBoundingClientRect().top <= line) on = i; });
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if (end && on >= 0) on = sections.length - 1;
    go(on);
  };
  const unlockSoon = () => {
    clearTimeout(lockTimer);
    lockTimer = window.setTimeout(() => { lock = false; spy(); }, 180);
  };
  window.addEventListener('scroll', () => {
    if (lock) unlockSoon();
    else if (!spyRaf) spyRaf = requestAnimationFrame(spy);
  }, { passive: true });

  // A click goes straight to its item, however many it crosses, and holds there while the page scrolls.
  nav.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
    const i = a ? links.indexOf(a) : -1;
    if (i < 0) return;
    lock = true;
    go(i);
    unlockSoon();
  });

  const relayout = () => {
    placeCopy();
    if (!s.moving) snap();
  };
  new ResizeObserver(relayout).observe(nav);
  document.fonts?.ready.then(relayout);
  relayout();
  spy();
}
