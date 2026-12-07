// Teacher's ginger cat. It lives in its own SVG layer (.cat-layer, same viewBox as the room) and has a life of its own:
// it sleeps on the dresser, now and then wakes up, stretches, jumps down, trots over to the window, hops onto the sill
// and watches the weather outside — then comes back, turns around and curls up again.
// "Mushugingni chaqir" → it comes to Teacher and jumps into the lap (BodyDirector then shows it held and petted);
// "qo'yib yubor" → it hops down and goes back to its place.

const SVGNS = 'http://www.w3.org/2000/svg';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FLOOR = 566;
const SPOT = { dresser: { x: 628, y: 343 }, sill: { x: 62, y: 330 } };

const FUR = '#d9893f', FUR2 = '#e09a50', STRIPE = '#b8692b';

const POSES = `
<g class="pose pose-sleep">
  <path class="cat-tail" d="M26 -6 C46 -6 52 -18 44 -26" fill="none" stroke="${FUR}" stroke-width="8" stroke-linecap="round"/>
  <g class="cat-body"><ellipse cx="0" cy="-15" rx="32" ry="16" fill="${FUR}"/>
    <path d="M-8 -29 q4 10 0 22 M4 -30 q4 10 0 24 M16 -27 q4 8 0 20" stroke="${STRIPE}" stroke-width="3" fill="none" stroke-linecap="round"/></g>
  <g class="cat-head"><circle cx="-28" cy="-12" r="13" fill="${FUR2}"/>
    <path d="M-38 -20 L-36 -33 L-29 -23 Z M-22 -23 L-15 -32 L-15 -18 Z" fill="${FUR2}"/>
    <path d="M-35 -21 L-34.5 -28 L-31 -23 Z" fill="#f4b9a0"/>
    <path d="M-35 -12 q3 2 6 0 M-25 -12 q3 2 6 0" stroke="#5a3a20" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <circle cx="-27" cy="-7" r="1.4" fill="#c46a6a"/></g>
  <ellipse cx="-14" cy="-1" rx="12" ry="4" fill="${FUR2}"/>
</g>
<g class="pose pose-walk">
  <g class="legs" stroke="${FUR}" stroke-width="6" stroke-linecap="round">
    <path class="leg l1" d="M-17 -14 L-17 -1"/><path class="leg l2" d="M-9 -14 L-9 -1"/>
    <path class="leg l3" d="M13 -14 L13 -1"/><path class="leg l4" d="M21 -14 L21 -1"/>
  </g>
  <path class="walk-tail" d="M24 -24 C38 -26 40 -42 34 -52" fill="none" stroke="${FUR}" stroke-width="6.5" stroke-linecap="round"/>
  <ellipse cx="2" cy="-22" rx="27" ry="11" fill="${FUR}"/>
  <path d="M-4 -32 q3 8 0 18 M6 -33 q3 8 0 19 M16 -31 q3 7 0 16" stroke="${STRIPE}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <g class="walk-head"><circle cx="-28" cy="-32" r="11" fill="${FUR2}"/>
    <path d="M-37 -38 L-35 -50 L-29 -41 Z M-24 -41 L-18 -50 L-17 -36 Z" fill="${FUR2}"/>
    <path d="M-34.5 -40 L-34 -46 L-31 -41.5 Z" fill="#f4b9a0"/>
    <circle cx="-32" cy="-33" r="1.8" fill="#2a3a1a"/><circle cx="-24" cy="-33" r="1.8" fill="#2a3a1a"/>
    <circle cx="-38" cy="-29" r="1.3" fill="#c46a6a"/>
    <path d="M-40 -28 l-8 -1 M-40 -26 l-8 2" stroke="#fff" stroke-width=".7" opacity=".8"/></g>
</g>
<g class="pose pose-watch">
  <path class="watch-tail" d="M12 -4 C24 -2 26 4 8 4 C-6 4 -18 2 -22 -2" fill="none" stroke="${FUR}" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M-17 -2 C-20 -22 -12 -36 0 -36 C12 -36 20 -22 17 -2 Z" fill="${FUR}"/>
  <path d="M-8 -30 q3 6 0 14 M0 -32 q3 7 0 16 M8 -30 q3 6 0 14" stroke="${STRIPE}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <g class="watch-head"><circle cx="0" cy="-44" r="12" fill="${FUR2}"/>
    <path d="M-11 -48 L-9 -61 L-2 -53 Z M11 -48 L9 -61 L2 -53 Z" fill="${FUR2}"/>
    <path d="M-6 -36 q6 4 12 0" stroke="${STRIPE}" stroke-width="2" fill="none"/></g>
</g>`;

export class CatDirector {
  #svg; #g; #pos = { ...SPOT.dresser }; #flip = 1;   // flip 1 = facing left
  #spot = 'dresser'; #busy = false; #gen = 0; #wanderT = 0;
  #canWander = () => true;
  #purr = null;

  constructor(svg, { canWander } = {}) {
    this.#svg = svg;
    if (canWander) this.#canWander = canWander;
    this.#g = document.createElementNS(SVGNS, 'g');
    this.#g.classList.add('cat');
    this.#g.innerHTML = `<g class="cat-inner">${POSES}</g>`;
    svg.append(this.#g);
    this.#pose('sleep');
    this.#place();
    this.#scheduleWander(45000 + Math.random() * 45000);
  }

  get spot() { return this.#spot; }

  #pose(name) { this.#g.dataset.pose = name; }
  #place() {
    const { x, y } = this.#pos;
    this.#g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${this.#flip} 1)`);
  }

  /** Move to (x,y) in `ms`; arc > 0 makes it a jump (parabola). Cancelled if a newer plan started. */
  #move(to, ms, arc = 0, gen = this.#gen) {
    const from = { ...this.#pos };
    if (to.x !== from.x) this.#flip = to.x < from.x ? 1 : -1;
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now) => {
        if (gen !== this.#gen) return resolve(false);
        const k = Math.min(1, (now - t0) / ms);
        const e = arc ? k : k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        this.#pos = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e - arc * 4 * k * (1 - k) };
        this.#place();
        if (k < 1) requestAnimationFrame(step); else resolve(true);
      };
      requestAnimationFrame(step);
    });
  }
  async #walk(x, gen) {
    this.#pose('walk'); this.#g.classList.add('walking');
    const ok = await this.#move({ x, y: FLOOR }, Math.abs(x - this.#pos.x) / 0.14, 0, gen);
    this.#g.classList.remove('walking');
    return ok;
  }
  async #jump(to, gen, arc = 70) {
    this.#pose('walk');
    const d = Math.hypot(to.x - this.#pos.x, to.y - this.#pos.y);
    return this.#move(to, 380 + d * 1.1, arc, gen);
  }
  async #stretch() {
    this.#pose('walk');
    await this.#g.firstElementChild.animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.14,.84)' }, { transform: 'scale(1,1)' }],
      { duration: 900, easing: 'ease-in-out' }).finished.catch(() => {});
  }
  /** Down to the floor from wherever the cat is now. */
  async #toFloor(gen) {
    if (this.#pos.y >= FLOOR - 1) return true;
    const side = this.#spot === 'sill' ? 40 : -30;
    return this.#jump({ x: this.#pos.x + side, y: FLOOR }, gen, 40);
  }

  #scheduleWander(ms) {
    clearTimeout(this.#wanderT);
    this.#wanderT = setTimeout(() => this.#wander(), ms);
  }

  /** dresser → floor → window sill (watch outside) → floor → dresser → sleep */
  async #wander() {
    if (this.#busy || this.#spot !== 'dresser' || !this.#canWander() || document.hidden) {
      this.#scheduleWander(30000); return;
    }
    const gen = ++this.#gen;
    this.#busy = true;
    try {
      await this.#stretch(); if (gen !== this.#gen) return;
      this.#spot = 'away';
      if (!await this.#toFloor(gen)) return;
      if (!await this.#walk(SPOT.sill.x + 40, gen)) return;
      if (!await this.#jump(SPOT.sill, gen, 60)) return;
      this.#spot = 'sill'; this.#pose('watch');
      await sleep(14000 + Math.random() * 10000); if (gen !== this.#gen) return;
      await this.#goHome(gen);
    } finally {
      if (gen === this.#gen) { this.#busy = false; this.#scheduleWander(120000 + Math.random() * 120000); }
    }
  }

  async #goHome(gen) {
    this.#spot = 'away';
    if (!await this.#toFloor(gen)) return false;
    if (!await this.#walk(SPOT.dresser.x - 34, gen)) return false;
    if (!await this.#jump(SPOT.dresser, gen, 70)) return false;
    this.#flip = 1; this.#place();
    this.#pose('sleep'); this.#spot = 'dresser';
    return true;
  }

  /** "Pish-pish!" → come to Teacher and jump onto the lap at `lap` (scene coords). Resolves when it has landed. */
  async comeTo(lap) {
    const gen = ++this.#gen;
    clearTimeout(this.#wanderT);
    this.#busy = true;
    this.#g.style.opacity = '1';
    this.#spot = 'away';
    if (this.#pos.y < FLOOR - 1) {
      this.#pose('walk');
      await sleep(250);
      if (!await this.#toFloor(gen)) return false;
    }
    const side = this.#pos.x > lap.x ? 1 : -1;
    if (!await this.#walk(lap.x + side * 95, gen)) return false;
    if (!await this.#jump({ x: lap.x + side * 10, y: lap.y }, gen, 50)) return false;
    this.#g.style.opacity = '0';                          // BodyDirector draws it held now
    this.#spot = 'lap';
    return true;
  }

  /** Released from the lap: hop down and go back to the dresser. */
  async leave(lap) {
    const gen = ++this.#gen;
    this.#pos = { x: lap.x + 30, y: lap.y }; this.#flip = -1;
    this.#pose('walk'); this.#place();
    this.#g.style.opacity = '1';
    this.#spot = 'away';
    await this.#jump({ x: lap.x + 110, y: FLOOR }, gen, 40);
    if (gen !== this.#gen) return;
    await this.#goHome(gen);
    if (gen === this.#gen) { this.#busy = false; this.#scheduleWander(150000 + Math.random() * 90000); }
  }

  /** A soft purr while being petted (WebAudio: rumbling noise, amplitude-modulated ~25 Hz). */
  purr(on) {
    try {
      if (on && !this.#purr) {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
        const am = ctx.createGain(); am.gain.value = 0.5;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 24;
        const depth = ctx.createGain(); depth.gain.value = 0.5;
        lfo.connect(depth).connect(am.gain);
        const out = ctx.createGain(); out.gain.value = 0;
        out.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 1.2);
        src.connect(lp).connect(am).connect(out).connect(ctx.destination);
        src.start(); lfo.start();
        this.#purr = { ctx, out };
      } else if (!on && this.#purr) {
        const { ctx, out } = this.#purr; this.#purr = null;
        out.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
        setTimeout(() => ctx.close().catch(() => {}), 800);
      }
    } catch { /* no audio: the purr is decoration only */ }
  }
}
