// Seasons: the classroom window shows the chosen season live (snow, spring rain running down the glass, falling autumn
// leaves, summer sun and birds), the wall clock shows the real time, and Teacher dresses for the weather
// (winter: hat, scarf, mittens · autumn: scarf · spring: a flower · summer: as is). Like a real tutor at home: the
// time of day is real too — morning light, evening glow, night sky with the table lamp on — and the cat sleeps nearby.
//
// Everything lives in its own unblurred SVG layer (.wx) with the room's viewBox, so the animated particles never force
// the big blurred room picture to repaint. The choice (auto = by today's month) is remembered in localStorage.

export const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
export const SEASON_LABEL = { auto: 'Avto', winter: 'Qish', spring: 'Bahor', summer: 'Yoz', autumn: 'Kuz' };
export const SEASON_ICON = { auto: '🗓', winter: '❄️', spring: '🌸', summer: '☀️', autumn: '🍂' };
const KEY = 'ustoz.season';

/** Uzbekistan's seasons by month: Dec–Feb winter, Mar–May spring, Jun–Aug summer, Sep–Nov autumn. */
export function autoSeason(d = new Date()) {
  const m = d.getMonth();
  return m === 11 || m <= 1 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn';
}

// small deterministic random → the same "weather" layout every load (no layout jumps)
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

// the window opening in room coordinates
const W = { x: 16, y: 90, w: 122, h: 236 };

function windowSvg() {
  const r = rng(7);
  const R = (a, b) => a + (b - a) * r();
  const f1 = (v) => v.toFixed(1);
  let snow = '', rain = '', leaves = '', petals = '', drops = '', birds = '';
  for (let i = 0; i < 34; i++) {
    const x = R(W.x - 10, W.x + W.w), rad = R(1.2, 2.8);
    snow += `<circle class="wx-p wx-snow" cx="${f1(x)}" cy="${W.y}" r="${f1(rad)}" style="--dx:${f1(R(-18, 18))}px;--d:${f1(R(6, 12))}s;--dl:-${f1(R(0, 12))}s;opacity:${f1(R(0.55, 0.95))}"/>`;
  }
  for (let i = 0; i < 30; i++) {
    const x = R(W.x, W.x + W.w + 30);
    rain += `<path class="wx-p wx-rain" d="M${f1(x)} ${W.y - 20} l-2.6 13" style="--d:${f1(R(0.55, 0.85))}s;--dl:-${f1(R(0, 1))}s"/>`;
  }
  const leafColors = ['#d9822b', '#c0502a', '#e3a33a', '#a8432a', '#d6a02c'];
  for (let i = 0; i < 12; i++) {
    const x = R(W.x, W.x + W.w);
    leaves += `<path class="wx-p wx-leaf" d="M${f1(x)} ${W.y} c3 -5 9 -5 10 0 c-1 5 -7 6 -10 0 z" fill="${leafColors[i % leafColors.length]}"
      style="--d:${f1(R(7, 12))}s;--dl:-${f1(R(0, 12))}s"/>`;
  }
  for (let i = 0; i < 10; i++) {
    const x = R(W.x, W.x + W.w);
    petals += `<ellipse class="wx-p wx-leaf" cx="${f1(x)}" cy="${W.y}" rx="2.6" ry="1.6" fill="#f7c6d9"
      style="--d:${f1(R(8, 13))}s;--dl:-${f1(R(0, 13))}s"/>`;
  }
  for (let i = 0; i < 16; i++) {                       // raindrops on the glass: sit, swell, then run down
    const x = R(W.x + 4, W.x + W.w - 4), y = R(W.y + 8, W.y + W.h * 0.6), s = R(0.8, 1.6);
    drops += `<g class="wx-drop" style="--run:${f1(R(60, 150))}px;--d:${f1(R(5, 11))}s;--dl:-${f1(R(0, 11))}s">
      <ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(1.6 * s)}" ry="${f1(2.2 * s)}" fill="#e9f3ff" fill-opacity=".35" stroke="#ffffff" stroke-opacity=".55" stroke-width=".6"/>
      <circle cx="${f1(x - 0.5 * s)}" cy="${f1(y - 0.8 * s)}" r="${f1(0.5 * s)}" fill="#fff" opacity=".8"/></g>`;
  }
  for (let i = 0; i < 18; i++) {                       // tiny static droplets left on the glass
    drops += `<circle cx="${f1(R(W.x + 3, W.x + W.w - 3))}" cy="${f1(R(W.y + 4, W.y + W.h - 6))}" r="${f1(R(0.5, 1.2))}" fill="#fff" opacity=".45"/>`;
  }
  let stars = '';
  for (let i = 0; i < 22; i++)
    stars += `<circle class="wx-star" cx="${f1(R(W.x + 2, W.x + W.w - 2))}" cy="${f1(R(W.y + 4, W.y + 150))}" r="${f1(R(0.5, 1.3))}" style="--d:${f1(R(2, 5))}s;--dl:-${f1(R(0, 5))}s"/>`;
  for (let i = 0; i < 3; i++)
    birds += `<path class="wx-p wx-bird" d="M${W.x - 20} ${f1(R(W.y + 25, W.y + 80))} q4 -4 8 0 q4 -4 8 0" style="--d:${f1(R(14, 22))}s;--dl:-${f1(R(0, 20))}s"/>`;

  // a tree outside, at the right of the window: trunk + branches, then season-specific crowns
  const trunk = `<path d="M108 330 C110 290 104 262 110 228 M110 262 C96 248 88 236 82 222 M109 246 C122 232 130 222 138 214
                  M110 232 C112 214 108 200 112 186 M88 236 C80 232 74 230 66 232" stroke="#5b4636" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  const blob = (cx, cy, rx, ry, fill, o = 1) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${o}"/>`;
  const crown = (c1, c2, c3) => blob(110, 196, 34, 26, c1) + blob(86, 214, 24, 18, c2) + blob(132, 214, 22, 18, c2) + blob(108, 176, 22, 16, c3);
  let blossoms = '';
  const rb = rng(3);
  for (let i = 0; i < 26; i++) blossoms += `<circle cx="${(76 + rb() * 70).toFixed(1)}" cy="${(170 + rb() * 60).toFixed(1)}" r="${(1.6 + rb() * 1.6).toFixed(1)}" fill="${i % 3 ? '#f9c5d8' : '#ffffff'}"/>`;

  return `
  <defs>
    <clipPath id="wxClip"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="3"/></clipPath>
    <linearGradient id="wxSky" x1="0" y1="0" x2="0" y2="1"><stop class="sky-a" offset="0"/><stop class="sky-b" offset="1"/></linearGradient>
    <radialGradient id="wxFrost" cx="0" cy="0" r="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".75"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <linearGradient id="wxGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <radialGradient id="wxLampGlow" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
  </defs>
  <!-- time of day: the room darkens in the evening / at night, the table lamp is on -->
  <rect class="night-dim" x="-300" y="-300" width="1280" height="1100"/>
  <g class="lamp-on"><ellipse cx="525" cy="300" rx="120" ry="95" fill="url(#wxLampGlow)"/>
    <path d="M504 304 L546 304 L536 270 L514 270 Z" fill="#ffe7a8"/><ellipse cx="525" cy="306" rx="22" ry="4" fill="#fff3c4" opacity=".9"/></g>
  <g clip-path="url(#wxClip)">
    <rect x="${W.x - 10}" y="${W.y - 10}" width="${W.w + 20}" height="${W.h + 20}" fill="url(#wxSky)"/>
    <g class="sx s-summer s-spring"><circle cx="42" cy="124" r="13" fill="#fff6c2"/><circle cx="42" cy="124" r="22" fill="#fff3a8" opacity=".35"/></g>
    <g class="wx-clouds">
      <g class="wx-cloud" style="--d:60s;--dl:-10s"><ellipse cx="40" cy="118" rx="20" ry="7"/><ellipse cx="54" cy="113" rx="13" ry="7"/></g>
      <g class="wx-cloud" style="--d:80s;--dl:-45s"><ellipse cx="96" cy="140" rx="24" ry="8"/><ellipse cx="110" cy="134" rx="14" ry="8"/></g>
    </g>
    <path class="wx-hill" d="M${W.x - 10} 282 q30 -26 62 -8 q30 -22 70 0 V340 H${W.x - 10} Z"/>
    <rect class="wx-ground" x="${W.x - 10}" y="296" width="${W.w + 20}" height="40"/>
    ${trunk}
    <g class="sx s-summer">${crown('#4f9a4a', '#3f8a40', '#6ab35a')}</g>
    <g class="sx s-spring">${crown('#7cc46c', '#69b45d', '#93d07f')}${blossoms}</g>
    <g class="sx s-autumn">${crown('#d9822b', '#c0502a', '#e3a33a')}</g>
    <g class="sx s-winter"><path d="M84 224 q-8 -6 -18 -4 M106 186 q4 -4 8 -2 M128 220 q6 -6 10 -6" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none"/>
      <path d="M100 300 q20 -6 40 0" stroke="#fff" stroke-width="6" stroke-linecap="round"/></g>
    <g class="sx s-winter">${snow}</g>
    <g class="sx s-spring">${rain}${petals}</g>
    <g class="sx s-autumn">${leaves}</g>
    <g class="sx s-summer">${birds}</g>
    <rect class="sky-tint" x="${W.x - 10}" y="${W.y - 10}" width="${W.w + 20}" height="${W.h + 20}"/>
    <g class="night-sky">${stars}<circle cx="104" cy="122" r="11" fill="#f4f1dc"/><circle cx="109" cy="118" r="10" fill="#1a2547" opacity=".0"/>
      <circle cx="100" cy="119" r="2" fill="#dcd8bf"/><circle cx="107" cy="127" r="1.6" fill="#dcd8bf"/>
      <g fill="#ffd27a" opacity=".85"><rect x="30" y="286" width="3" height="3"/><rect x="44" y="280" width="3" height="3"/><rect x="62" y="290" width="3" height="3"/></g></g>
    <rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" fill="url(#wxGlass)"/>
    <g class="sx s-spring s-autumn">${drops}</g>
    <g class="sx s-winter">
      <circle cx="${W.x}" cy="${W.y + W.h}" r="46" fill="url(#wxFrost)"/><circle cx="${W.x + W.w}" cy="${W.y}" r="34" fill="url(#wxFrost)"/>
      <circle cx="${W.x + W.w}" cy="${W.y + W.h}" r="40" fill="url(#wxFrost)"/>
    </g>
  </g>
  <!-- frame, mullions, sill, a pot plant -->
  <rect x="${W.x - 4}" y="${W.y - 4}" width="${W.w + 8}" height="${W.h + 8}" rx="4" fill="none" stroke="#efe9dc" stroke-width="9"/>
  <path d="M${W.x + W.w / 2} ${W.y} V${W.y + W.h} M${W.x} ${W.y + 112} H${W.x + W.w}" stroke="#efe9dc" stroke-width="6"/>
  <rect x="${W.x - 14}" y="${W.y + W.h + 2}" width="${W.w + 28}" height="10" rx="3" fill="#e6dccb"/>
  <path d="M112 ${W.y + W.h + 2} L108 ${W.y + W.h - 22} L136 ${W.y + W.h - 22} L132 ${W.y + W.h + 2} Z" fill="#b5653a"/>
  <path d="M122 ${W.y + W.h - 22} C112 ${W.y + W.h - 44} 108 ${W.y + W.h - 54} 116 ${W.y + W.h - 58} C120 ${W.y + W.h - 44} 122 ${W.y + W.h - 34} 122 ${W.y + W.h - 22}
           C125 ${W.y + W.h - 40} 132 ${W.y + W.h - 50} 140 ${W.y + W.h - 52} C142 ${W.y + W.h - 40} 132 ${W.y + W.h - 30} 122 ${W.y + W.h - 22}" fill="#4f9a5a"/>
  <!-- curtains: drawn closed, opened by scaling toward the sides (Teacher can close / open them) -->
  <rect class="curtain-dim" x="-300" y="-300" width="1280" height="1100"/>
  <g class="curtain curtain-l">
    <path d="M-14 74 L80 74 C74 150 84 230 76 340 L-14 340 Z" fill="#7a8f6a"/>
    <g stroke="#5f7352" stroke-width="2.4" opacity=".6" fill="none"><path d="M4 80 C2 170 8 260 0 336"/><path d="M24 80 C22 170 30 260 20 336"/>
      <path d="M44 80 C42 170 50 260 40 336"/><path d="M62 80 C60 170 68 260 58 336"/></g>
    <path d="M-14 334 L76 334 L76 340 L-14 340 Z" fill="#d4a93c" opacity=".8"/>
  </g>
  <g class="curtain curtain-r">
    <path d="M170 74 L74 74 C80 150 70 230 80 340 L170 340 Z" fill="#7a8f6a"/>
    <g stroke="#5f7352" stroke-width="2.4" opacity=".6" fill="none"><path d="M152 80 C154 170 146 260 154 336"/><path d="M132 80 C134 170 126 260 134 336"/>
      <path d="M112 80 C114 170 106 260 114 336"/><path d="M94 80 C96 170 88 260 96 336"/></g>
    <path d="M80 334 L170 334 L170 340 L80 340 Z" fill="#d4a93c" opacity=".8"/>
  </g>
  <path class="tieback" d="M12 222 q10 6 2 14 M136 222 q-10 6 -2 14" stroke="#d4a93c" stroke-width="5" fill="none" stroke-linecap="round"/>
  <rect x="-12" y="66" width="190" height="9" rx="4" fill="#6e4a2c"/>
  <g fill="#8a6a2a">${[-6, 8, 22, 36, 50, 64].map((x) => `<circle class="ring-l" cx="${x}" cy="74" r="3"/>`).join('')}</g>
  <!-- wall clock: real time -->
  <g transform="translate(578 110)">
    <circle r="27" fill="#000" opacity=".18" transform="translate(2 3)"/>
    <circle r="26" fill="#f8f6f0" stroke="#3a3a3a" stroke-width="4.5"/>
    <g stroke="#3a3a3a" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6, r1 = i % 3 ? 18 : 15.5;
      return `<path d="M${(Math.sin(a) * r1).toFixed(1)} ${(-Math.cos(a) * r1).toFixed(1)} L${(Math.sin(a) * 21).toFixed(1)} ${(-Math.cos(a) * 21).toFixed(1)}" stroke-width="${i % 3 ? 1.4 : 2.4}"/>`;
    }).join('')}</g>
    <path class="clk-h" d="M0 3 L0 -11" stroke="#222" stroke-width="3.4" stroke-linecap="round"/>
    <path class="clk-m" d="M0 4 L0 -17" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
    <path class="clk-s" d="M0 6 L0 -19" stroke="#c0392b" stroke-width="1" stroke-linecap="round"/>
    <circle r="2.6" fill="#c0392b"/>
  </g>`;
}

export class SeasonDirector {
  #card; #svg; #btn; #menu; #choice = 'auto'; #timer = 0;
  #hands = {};

  /** @param {HTMLElement} card  the .call-card  @param {HTMLButtonElement} btn  the season button on the card */
  constructor(card, btn) {
    this.#card = card;
    this.#svg = card.querySelector('.scene .wx');
    this.#btn = btn;
    this.#svg.innerHTML = windowSvg();
    for (const k of ['h', 'm', 's']) this.#hands[k] = this.#svg.querySelector('.clk-' + k);
    try { this.#choice = localStorage.getItem(KEY) || 'auto'; } catch { /* private mode */ }
    if (this.#choice !== 'auto' && !SEASONS.includes(this.#choice)) this.#choice = 'auto';
    this.#buildMenu();
    this.#apply();
    this.#tickClock();
    this.#timer = setInterval(() => this.#tickClock(), 1000);
  }

  get season() { return this.#choice === 'auto' ? autoSeason() : this.#choice; }

  set(choice) {
    this.#choice = choice === 'auto' || SEASONS.includes(choice) ? choice : 'auto';
    try { localStorage.setItem(KEY, this.#choice); } catch { /* ignore */ }
    this.#apply();
  }

  #apply() {
    const s = this.season;
    this.#card.dataset.season = s;
    delete this.#card.dataset.hat; delete this.#card.dataset.scarf;       // a new season → the season's own outfit
    document.documentElement.dataset.season = s;            // the wide-shot body (gloves) reads it too
    this.#btn.textContent = SEASON_ICON[s];
    const label = `Fasl: ${SEASON_LABEL[s]}${this.#choice === 'auto' ? ' (avto)' : ''}`;
    this.#btn.title = label; this.#btn.setAttribute('aria-label', label + ' — o\'zgartirish');
    for (const b of this.#menu.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.v === this.#choice));
  }

  /** Teacher closes / opens the curtains ("pardani yop"). */
  curtains(closed) { this.#card.classList.toggle('curtains-closed', closed); }
  get curtainsClosed() { return this.#card.classList.contains('curtains-closed'); }

  /** Hat / scarf on or off ("shapkangni yech", "sharfingni kiy") — animated, overrides the season's outfit. */
  async wardrobe(item, on) {
    const sel = item === 'hat' ? '#avatar .acc-hat' : '#avatar .acc-scarf';
    const el = this.#card.querySelector(sel);
    const lift = item === 'hat' ? 'translate(0px,-90px) rotate(-14deg)' : 'translate(0px,40px) scale(.9)';
    const visible = el && getComputedStyle(el).display !== 'none';
    if (!on) {
      if (visible) await el.animate([{ transform: 'none', opacity: 1 }, { transform: lift, opacity: 0 }],
        { duration: 700, easing: 'cubic-bezier(.5,0,.6,1)' }).finished.catch(() => {});
      this.#card.dataset[item] = 'off';
    } else {
      this.#card.dataset[item] = 'on';
      if (!visible && el) await el.animate([{ transform: lift, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 750, easing: 'cubic-bezier(.3,1.3,.6,1)' }).finished.catch(() => {});
    }
  }

  #buildMenu() {
    this.#menu = document.createElement('div');
    this.#menu.className = 'season-menu';
    this.#menu.hidden = true;
    this.#menu.setAttribute('role', 'radiogroup');
    this.#menu.setAttribute('aria-label', 'Fasl');
    this.#menu.innerHTML = ['auto', ...SEASONS].map((v) =>
      `<button type="button" role="radio" data-v="${v}"><span aria-hidden="true">${SEASON_ICON[v]}</span> ${SEASON_LABEL[v]}</button>`).join('');
    this.#btn.after(this.#menu);
    this.#btn.addEventListener('click', (e) => { e.stopPropagation(); this.#menu.hidden = !this.#menu.hidden; });
    this.#menu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      this.set(b.dataset.v);
      this.#menu.hidden = true;
    });
    document.addEventListener('click', (e) => { if (!this.#menu.hidden && !this.#menu.contains(e.target)) this.#menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#menu.hidden = true; });
  }

  #tickClock() {
    const d = new Date();
    const hr = d.getHours();
    let phase = hr >= 20 || hr < 5 ? 'night' : hr < 8 ? 'morning' : hr < 17 ? 'day' : 'evening';
    try { phase = localStorage.getItem('ustoz.daytime') || phase; } catch { /* preview override (dev) */ }
    if (this.#card.dataset.daytime !== phase) this.#card.dataset.daytime = phase;
    const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    this.#hands.h?.setAttribute('transform', `rotate(${(h * 30).toFixed(2)})`);
    this.#hands.m?.setAttribute('transform', `rotate(${(m * 6).toFixed(2)})`);
    this.#hands.s?.setAttribute('transform', `rotate(${s * 6})`);
    if (this.#choice === 'auto' && this.#card.dataset.season !== autoSeason()) this.#apply();   // new month, new season
  }
}
