// "Ustoz" bust avatar — procedural SVG on a blendshape-like rig.
//
// Layers, evaluated every frame:
//   1. base expression   ← pipeline state (idle/listening/thinking) or the current segment's emotion while speaking
//   2. anger modulation  ← persistent angerLevel 0..10 (furrow, narrowed eyes, flush, frown)
//   3. procedural life   ← blinks (incl. slow skeptical blinks), micro-saccades, breathing, speech bob
//   4. micro-expressions ← timed facialCues from the LLM (eye_roll, smirk, head_shake …) with attack/release
//   5. mouth             ← visemes × audio energy; during laughter purely audio-driven
// Same API maps 1:1 onto ARKit blendshapes if you swap this for a Three.js GLB later.

const STATES = ['idle', 'listening', 'thinking', 'speaking'];
const EMOTIONS = ['neutral', 'laughing', 'angry', 'scolding', 'shocked', 'thinking', 'skeptical', 'encouraging', 'explaining',
  'apologetic', 'curious',
  // contract v2
  'mocking', 'shy_flustered', 'angry_flame', 'hurt_apologetic', 'teaching', 'annoyed_cutoff'];

const MOUTH = {
  rest: { open: 0.04, width: 1.0, round: 0 },
  A:    { open: 0.95, width: 1.05, round: 0 },
  E:    { open: 0.5, width: 1.15, round: 0 },
  I:    { open: 0.3, width: 1.22, round: 0 },
  O:    { open: 0.75, width: 0.72, round: 0.8 },
  U:    { open: 0.35, width: 0.58, round: 1 },
  MBP:  { open: 0.0, width: 0.95, round: 0 },
  FV:   { open: 0.12, width: 1.0, round: 0, teeth: 1 },
  L:    { open: 0.42, width: 1.0, round: 0 },
};

// Rig channels and their neutral values
const NEUTRAL = {
  browL: 0, browR: 0, furrow: 0, lidL: 1, lidR: 1, squint: 0, lookX: 0, lookY: 0,
  smileL: 0.15, smileR: 0.15, tilt: 0, nod: 0, shake: 0, lean: 0, flush: 0, jaw: 0,
  fwd: 0,          // lean toward the viewer (curious_inspect): scales the head up slightly
  blush: 0,        // pink, bashful (≠ flush, which is red anger)
  forehead: 0,     // horizontal forehead creases (peshona tirishishi); raised brows add to it automatically
  hand: 0,         // 0..1 hand cupped to the ear (listening to a quiet voice)
  turn: 0,         // -1..1 whole upper body turned left/right ("o'ngga qarang")
  pitch: 0,        // -1 up .. 1 down
};
const X = (o) => ({ ...NEUTRAL, ...o });
const EXPR = {
  idle:        X({}),
  // active listening: leans in, steady eye contact, attentive tilt, faint open smile
  // active listening: leans in, ear turned toward the student, eyes locked on, brows gathered in concentration
  listening:   X({ browL: 0.32, browR: 0.12, furrow: 0.22, lidL: 1.0, lidR: 1.0, squint: 0.12, smileL: 0.12, smileR: 0.18,
                   tilt: 8, fwd: 1.0, lookX: -0.12 }),
  thinking:    X({ browL: 0.35, browR: -0.05, furrow: 0.2, lidL: 0.9, lidR: 0.9, lookX: -0.6, lookY: -0.7, smileL: 0, smileR: 0, tilt: -4 }),
  neutral:     X({ smileL: 0.1, smileR: 0.1 }),
  explaining:  X({ browL: 0.25, furrow: 0.1, smileL: 0.2, smileR: 0.2, tilt: -2 }),
  encouraging: X({ browL: 0.4, browR: 0.4, smileL: 0.85, smileR: 0.85, squint: 0.25, tilt: 3 }),
  laughing:    X({ browL: 0.35, browR: 0.35, smileL: 1, smileR: 1, squint: 0.75, lidL: 0.55, lidR: 0.55, lean: -4, tilt: 2 }),
  angry:       X({ browL: -0.35, browR: -0.35, furrow: 1, lidL: 0.75, lidR: 0.75, squint: 0.35, smileL: -0.5, smileR: -0.5, flush: 0.55 }),
  scolding:    X({ browL: -0.2, browR: -0.2, furrow: 0.8, lidL: 0.92, lidR: 0.92, smileL: -0.35, smileR: -0.35, flush: 0.35, tilt: -2 }),
  shocked:     X({ browL: 1, browR: 1, lidL: 1.35, lidR: 1.35, smileL: -0.1, smileR: -0.1, lean: -3, jaw: 0.35 }),
  skeptical:   X({ browL: -0.15, browR: 0.6, furrow: 0.25, lidL: 0.8, lidR: 0.8, squint: 0.3, smileL: -0.1, smileR: 0.45, tilt: -3 }),
  // negative furrow = inner brow ends RAISED → the soft, worried "I'm sorry" look
  apologetic:  X({ browL: 0.1, browR: 0.1, furrow: -0.8, lidL: 0.86, lidR: 0.86, lookY: 0.3, smileL: 0.12, smileR: 0.12, tilt: 6 }),
  curious:     X({ browL: 0.5, browR: 0.2, lidL: 1.12, lidR: 1.12, lookY: 0.35, fwd: 1, tilt: 4, smileL: 0.1, smileR: 0.2 }),
  // --- contract v2 emotions ---
  teaching:        X({ browL: 0.3, browR: 0.2, furrow: 0.05, smileL: 0.25, smileR: 0.25, tilt: -2 }),
  mocking:         X({ browL: -0.2, browR: 0.75, furrow: 0.2, lidL: 0.78, lidR: 0.85, squint: 0.35, smileL: -0.05, smileR: 0.8, tilt: -4 }),
  // bashful: eyes slide down and away, shy smile, head ducks, cheeks go pink
  shy_flustered:   X({ browL: 0.25, browR: 0.25, furrow: -0.35, lidL: 0.78, lidR: 0.78, lookX: 0.7, lookY: 0.6, squint: 0.2,
                       smileL: 0.55, smileR: 0.7, tilt: 7, nod: 3, blush: 1 }),
  angry_flame:     X({ browL: -0.55, browR: -0.55, furrow: 1.15, lidL: 0.66, lidR: 0.66, squint: 0.45, smileL: -0.7, smileR: -0.7,
                       flush: 0.85, jaw: 0.08, fwd: 0.5 }),
  // "chala gap": frown, creased forehead, narrowed eyes, one corner pulled down, head tipped away
  annoyed_cutoff:  X({ browL: -0.35, browR: -0.1, furrow: 0.95, forehead: 0.55, lidL: 0.7, lidR: 0.76, squint: 0.55,
                       smileL: -0.45, smileR: -0.2, tilt: -5, lookX: 0.2, flush: 0.2 }),
  hurt_apologetic: X({ browL: 0.1, browR: 0.1, furrow: -0.85, lidL: 0.84, lidR: 0.84, lookY: 0.35, smileL: 0.1, smileR: 0.1, tilt: 7 }),
};

// Micro-expressions: duration (ms) and per-frame deltas as a function of p (0..1) and envelope e (0..1).
const TAU = Math.PI * 2;
const CUES = {
  eye_roll:        { dur: 1000, f: (p, e) => ({ lookY: -1.2 * e, lookX: Math.cos(p * Math.PI) * 0.7 * e, lidL: -0.15 * e, lidR: -0.15 * e, tilt: 2 * e }) },
  squint:          { dur: 900,  f: (p, e) => ({ squint: 0.8 * e, lidL: -0.3 * e, lidR: -0.3 * e, furrow: 0.2 * e }) },
  wide_eyes_shock: { dur: 1000, f: (p, e) => ({ lidL: 0.45 * e, lidR: 0.45 * e, browL: 0.9 * e, browR: 0.9 * e, lean: -3 * e, jaw: 0.3 * e }) },
  smirk:           { dur: 1300, f: (p, e) => ({ smileR: 0.75 * e, smileL: -0.15 * e, browR: 0.25 * e, squint: 0.15 * e }) },
  brow_furrow:     { dur: 1300, f: (p, e) => ({ furrow: 0.85 * e, browL: -0.3 * e, browR: -0.3 * e, lidL: -0.12 * e, lidR: -0.12 * e }) },
  slow_blink:      { dur: 750,  f: (p) => { const c = Math.sin(p * Math.PI); return { lidL: -1.1 * c, lidR: -1.1 * c }; } },
  head_shake:      { dur: 1000, f: (p, e) => ({ shake: Math.sin(p * TAU * 2.5) * 7 * e }) },
  nod:             { dur: 650,  f: (p) => ({ nod: Math.sin(p * TAU) * 5 }) },
  brow_raise_one:  { dur: 1000, f: (p, e) => ({ browR: 0.8 * e, browL: 0.1 * e }) },
  brow_raise:      { dur: 1000, f: (p, e) => ({ browL: 0.75 * e, browR: 0.85 * e, lidL: 0.15 * e, lidR: 0.15 * e }) },
  // --- body-language cues (Phase 5) ---
  laugh_hard:      { dur: 1600, f: (p, e) => ({ lean: -7 * e, tilt: 4 * e, jaw: 0.7 * e * (0.6 + 0.4 * Math.abs(Math.sin(p * TAU * 4))),
                                                squint: 0.85 * e, lidL: -0.5 * e, lidR: -0.5 * e, smileL: 1 * e, smileR: 1 * e,
                                                nod: Math.sin(p * TAU * 4) * 3 * e, browL: 0.3 * e, browR: 0.3 * e }) },
  apologetic_soft: { dur: 1800, f: (p, e) => ({ furrow: -0.6 * e, tilt: 5 * e, lookY: 0.35 * e, lidL: -0.12 * e, lidR: -0.12 * e,
                                                nod: Math.sin(p * Math.PI) * 2 }) },
  curious_inspect: { dur: 1600, f: (p, e) => ({ fwd: 1.2 * e, lookY: 0.5 * e, lookX: Math.sin(p * TAU) * 0.4 * e,
                                                lidL: 0.15 * e, lidR: 0.15 * e, browL: 0.4 * e, tilt: 3 * e }) },
  nod_agree:       { dur: 800,  f: (p) => ({ nod: Math.sin(p * TAU * 1.5) * 5 * (1 - p * 0.5) }) },
  shake_head_no:   { dur: 1000, f: (p, e) => ({ shake: Math.sin(p * TAU * 2.5) * 8 * e, furrow: 0.2 * e }) },
  thinking_look_up:{ dur: 1500, f: (p, e) => ({ lookY: -1.1 * e, lookX: -0.6 * e, browL: 0.35 * e, tilt: -3 * e, smileL: -0.1 * e }) },
  surprised_brow_raise: { dur: 900, f: (p, e) => ({ browL: 1 * e, browR: 1 * e, lidL: 0.35 * e, lidR: 0.35 * e, jaw: 0.15 * e }) },
  // --- contract v2 cues ---
  bashful_look:    { dur: 1500, f: (p, e) => ({ lookX: 0.9 * e, lookY: 0.7 * e, blush: 0.7 * e, smileL: 0.3 * e, smileR: 0.4 * e,
                                                tilt: 5 * e, lidL: -0.2 * e, lidR: -0.2 * e }) },
  // "hozir hushimdan ketaman": eyes roll up, lids droop, head sways back, then a shake to come round
  faint_dramatic:  { dur: 2200, f: (p, e) => ({ lookY: -1.3 * e, lidL: -0.55 * e, lidR: -0.55 * e, lean: -6 * e, jaw: 0.25 * e,
                                                tilt: Math.sin(p * TAU * 1.5) * 9 * e, blush: 0.4 * e,
                                                shake: p > 0.75 ? Math.sin((p - 0.75) * TAU * 6) * 5 * (1 - p) * 4 : 0 }) },
};
// v2 names that reuse existing motions
// --- v2.1 upper-face detail ---
CUES.forehead_crease = { dur: 1400, f: (p, e) => ({ forehead: 0.95 * e, furrow: 0.5 * e, browL: -0.1 * e, browR: -0.1 * e }) };
CUES.squint_annoyed = { dur: 1300, f: (p, e) => ({ squint: 0.75 * e, lidL: -0.3 * e, lidR: -0.25 * e, furrow: 0.5 * e, smileL: -0.3 * e }) };
// "ensasi qotishi": eyes roll up in an arc, a heavy slow blink at the top, head tips back, tiny exasperated shake
CUES.exasperated_roll = { dur: 1700, f: (p, e) => {
  const blink = p > 0.45 && p < 0.7 ? Math.sin(((p - 0.45) / 0.25) * Math.PI) : 0;
  return { lookY: -1.3 * Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5) * e, lookX: Math.cos(p * Math.PI) * 0.6 * e,
           lidL: -0.25 * e - 1.1 * blink, lidR: -0.25 * e - 1.1 * blink, lean: -4 * e, tilt: -6 * e,
           shake: p > 0.7 ? Math.sin((p - 0.7) * TAU * 3) * 3 * (1 - p) * 3 : 0, forehead: 0.4 * e };
} };
CUES.mouth_smile = { dur: 1400, f: (p, e) => ({ smileL: 0.9 * e, smileR: 0.9 * e, squint: 0.2 * e }) };
CUES.nod_small = { dur: 520, f: (p) => ({ nod: Math.sin(p * Math.PI) * 3.2, browL: 0.1 * Math.sin(p * Math.PI) }) };   // "mm-hm"
CUES.laugh_motion = CUES.laugh_hard;
CUES.ensa_qotish = CUES.exasperated_roll;
CUES.wide_eyes = CUES.wide_eyes_shock;
CUES.head_nod = CUES.nod_agree;
CUES.head_shake = CUES.shake_head_no;
const envelope = (p) => (p < 0.18 ? Math.max(0, p / 0.18) : p > 0.7 ? Math.max(0, (1 - p) / 0.3) : 1);
const ease = (x) => x * x * (3 - 2 * x);

const SVG = `
<svg viewBox="0 0 400 460" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Teacher — robot ustoz">
  <defs>
    <radialGradient id="rbShell" cx="38%" cy="30%" r="78%">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef1f5"/><stop offset=".85" stop-color="#cfd5de"/><stop offset="1" stop-color="#aeb6c3"/>
    </radialGradient>
    <radialGradient id="rbBody" cx="40%" cy="25%" r="85%">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e9edf2"/><stop offset="1" stop-color="#b9c1cc"/>
    </radialGradient>
    <linearGradient id="rbArm" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#c3cad4"/><stop offset=".45" stop-color="#ffffff"/><stop offset="1" stop-color="#b3bbc6"/>
    </linearGradient>
    <radialGradient id="rbDark" cx="35%" cy="30%" r="75%">
      <stop offset="0" stop-color="#5b616c"/><stop offset=".6" stop-color="#2f343c"/><stop offset="1" stop-color="#16191e"/>
    </radialGradient>
    <radialGradient id="rbSocket" cx="50%" cy="45%" r="55%">
      <stop offset=".72" stop-color="#5a6069"/><stop offset=".9" stop-color="#454a52"/><stop offset="1" stop-color="#363a41"/>
    </radialGradient>
    <radialGradient id="rbEye" cx="42%" cy="38%" r="65%">
      <stop offset="0" stop-color="#1d2733"/><stop offset=".7" stop-color="#090c11"/><stop offset="1" stop-color="#000"/>
    </radialGradient>
    <radialGradient id="rbIris" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#0d1a28"/><stop offset=".7" stop-color="#24507a"/><stop offset="1" stop-color="#4c86b8" stop-opacity=".85"/>
    </radialGradient>
    <radialGradient id="rbGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rbShade" cx="50%" cy="20%" r="80%">
      <stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/>
    </radialGradient>
    <clipPath id="rb-eye-clip-l"><circle cx="146" cy="192" r="37"/></clipPath>
    <clipPath id="rb-eye-clip-r"><circle cx="254" cy="192" r="37"/></clipPath>
  </defs>

  <!-- ===== body (bust): neck, white egg torso, shoulder joints, arms, chest light ===== -->
  <g id="body">
    <rect x="178" y="300" width="44" height="70" rx="14" fill="url(#rbDark)"/>
    <g stroke="#14171b" stroke-width="2" opacity=".6"><path d="M180 322 H220 M180 336 H220 M180 350 H220"/></g>
    <path d="M70 470 C66 430 78 402 104 392 L120 470 Z" fill="url(#rbArm)"/>
    <path d="M330 470 C334 430 322 402 296 392 L280 470 Z" fill="url(#rbArm)"/>
    <path d="M104 470 C96 418 128 368 200 360 C272 368 304 418 296 470 Z" fill="url(#rbBody)"/>
    <path d="M104 470 C96 418 128 368 200 360 C272 368 304 418 296 470 Z" fill="url(#rbShade)"/>
    <path d="M124 448 Q200 474 276 448 L282 470 L118 470 Z" fill="url(#rbDark)"/>
    <ellipse cx="160" cy="388" rx="34" ry="10" fill="#fff" opacity=".75" transform="rotate(-14 160 388)"/>
    <circle cx="106" cy="396" r="21" fill="url(#rbDark)"/><circle cx="100" cy="389" r="6" fill="#fff" opacity=".25"/>
    <circle cx="294" cy="396" r="21" fill="url(#rbDark)"/><circle cx="288" cy="389" r="6" fill="#fff" opacity=".25"/>
    <!-- seasonal scarf (winter: red, autumn: mustard — colours from CSS) -->
    <g class="acc acc-scarf">
      <path class="scarf-a" d="M142 334 Q200 356 258 334 L264 366 Q200 390 136 366 Z"/>
      <path class="scarf-b" d="M140 346 Q200 368 260 346 L262 354 Q200 376 138 354 Z"/>
      <path class="scarf-a" d="M146 360 L176 362 L170 446 L140 442 Z"/>
      <path class="scarf-b" d="M145 392 L173 394 L172 404 L144 402 Z M143 418 L171 420 L170 430 L142 428 Z"/>
      <g class="scarf-b" stroke-width="2.4" stroke-linecap="round"><path d="M143 444 v8 M150 445 v8 M157 446 v8 M164 446 v8 M170 447 v7"/></g>
      <ellipse class="scarf-a" cx="160" cy="364" rx="16" ry="12"/>
    </g>
    <g id="chest">
      <circle cx="200" cy="414" r="15" fill="#2a2f37"/>
      <circle id="chest-glow" cx="200" cy="414" r="18" fill="#38bdf8" opacity=".25"/>
      <circle id="chest-light" cx="200" cy="414" r="8" fill="#38bdf8"/>
      <circle cx="197" cy="411" r="2.5" fill="#fff" opacity=".8"/>
    </g>
  </g>

  <!-- ===== head ===== -->
  <g id="head">
    <!-- antenna -->
    <g id="antenna">
      <path d="M200 72 L200 40" stroke="#c4cbd5" stroke-width="5" stroke-linecap="round"/>
      <path d="M200 72 L200 40" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>
      <circle id="antenna-glow" cx="200" cy="32" r="17" fill="#93c5fd" opacity=".35"/>
      <circle id="antenna-tip" cx="200" cy="32" r="8.5" fill="#93c5fd"/>
      <circle cx="197" cy="29" r="2.6" fill="#fff" opacity=".85"/>
    </g>
    <!-- ear pods (headphone-like) -->
    <g id="ear-l">
      <ellipse cx="56" cy="196" rx="34" ry="46" fill="url(#rbDark)"/>
      <ellipse cx="50" cy="196" rx="22" ry="34" fill="url(#rbShell)"/>
      <ellipse cx="47" cy="196" rx="10" ry="18" fill="#c9d0da"/>
      <ellipse cx="44" cy="184" rx="5" ry="9" fill="#fff" opacity=".8"/>
    </g>
    <g id="ear-r">
      <ellipse cx="344" cy="196" rx="34" ry="46" fill="url(#rbDark)"/>
      <ellipse cx="350" cy="196" rx="22" ry="34" fill="url(#rbShell)"/>
      <ellipse cx="353" cy="196" rx="10" ry="18" fill="#c9d0da"/>
      <ellipse cx="350" cy="184" rx="5" ry="9" fill="#fff" opacity=".8"/>
    </g>
    <!-- the shell -->
    <ellipse cx="200" cy="192" rx="150" ry="128" fill="url(#rbShell)"/>
    <ellipse cx="200" cy="192" rx="150" ry="128" fill="url(#rbShade)"/>
    <ellipse cx="146" cy="104" rx="66" ry="24" fill="#fff" opacity=".85" transform="rotate(-18 146 104)"/>
    <ellipse cx="262" cy="92" rx="22" ry="8" fill="#fff" opacity=".55" transform="rotate(16 262 92)"/>
    <path d="M86 268 Q200 330 314 268" fill="none" stroke="#aab2bf" stroke-width="2" opacity=".35"/>
    <!-- seasonal clothes (shown by CSS from the card's data-season) -->
    <g class="acc acc-hat">
      <path d="M84 98 C86 44 138 20 200 20 C262 20 314 44 316 98 Q200 76 84 98 Z" fill="#c62f3a"/>
      <path d="M96 60 Q200 34 304 60" fill="none" stroke="#f3e9dc" stroke-width="7" opacity=".9"/>
      <path d="M90 80 Q200 56 310 80" fill="none" stroke="#a52530" stroke-width="5" opacity=".7"/>
      <path d="M70 92 Q200 66 330 92 L334 116 Q200 92 66 116 Z" fill="#b2262f"/>
      <g stroke="#8e1d26" stroke-width="2.2" opacity=".7">${Array.from({ length: 21 }, (_, i) => {
        const x = 76 + i * 12.4, y0 = 92 - Math.sin((i / 20) * Math.PI) * 24, y1 = 114 - Math.sin((i / 20) * Math.PI) * 22;
        return `<path d="M${x.toFixed(1)} ${(y0 + 3).toFixed(1)} L${x.toFixed(1)} ${(y1 - 2).toFixed(1)}"/>`;
      }).join('')}</g>
      <circle cx="200" cy="20" r="19" fill="#f4f1ea"/><circle cx="194" cy="14" r="7" fill="#fff"/>
      <g fill="#e2dccf"><circle cx="188" cy="26" r="3"/><circle cx="208" cy="28" r="3"/><circle cx="212" cy="14" r="2.6"/></g>
    </g>
    <g class="acc acc-flower" transform="translate(304 92) rotate(18)">
      <path d="M0 4 C6 18 2 30 -6 38" stroke="#4f9a4a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse cx="4" cy="22" rx="7" ry="3.4" fill="#5fae55" transform="rotate(-30 4 22)"/>
      ${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-9" rx="6" ry="9" fill="#f7a8c4" transform="rotate(${a})"/>`).join('')}
      <circle r="5.5" fill="#ffd34d"/><circle cx="-1.5" cy="-1.5" r="1.8" fill="#fff6c2"/>
    </g>

    <g id="face">
      <!-- cheeks: pink (shy / happy) and red (anger) -->
      <g id="blush" opacity="0">
        <ellipse cx="128" cy="252" rx="24" ry="11" fill="#ff8fb1" opacity=".6"/>
        <ellipse cx="272" cy="252" rx="24" ry="11" fill="#ff8fb1" opacity=".6"/>
      </g>
      <g id="flush" opacity="0">
        <ellipse cx="128" cy="252" rx="28" ry="13" fill="#ff3b30" opacity=".45"/>
        <ellipse cx="272" cy="252" rx="28" ry="13" fill="#ff3b30" opacity=".45"/>
      </g>
      <!-- LED brows -->
      <path id="brow-l" fill="none" stroke="#a7afbb" stroke-width="4.5" stroke-linecap="round"/>
      <path id="brow-r" fill="none" stroke="#a7afbb" stroke-width="4.5" stroke-linecap="round"/>
      <!-- eyes: dark socket ring, glossy black eye, iris, highlights, shutter lids -->
      <circle cx="146" cy="192" r="50" fill="url(#rbSocket)"/>
      <circle cx="254" cy="192" r="50" fill="url(#rbSocket)"/>
      <circle cx="146" cy="192" r="37" fill="url(#rbEye)"/>
      <circle cx="254" cy="192" r="37" fill="url(#rbEye)"/>
      <g clip-path="url(#rb-eye-clip-l)">
        <g id="iris-l" class="pupil"><circle cx="146" cy="192" r="23" fill="url(#rbIris)"/><circle class="pupil-core" cx="146" cy="192" r="11" fill="#000"/>
          <circle cx="158" cy="178" r="12" fill="#fff"/><circle cx="135" cy="205" r="5" fill="#fff" opacity=".85"/><circle cx="160" cy="203" r="2.6" fill="#fff" opacity=".7"/></g>
        <path id="lid-top-l" class="lid" fill="#20242b" stroke="#9fb4c8" stroke-width="3" stroke-linejoin="round"/><path id="lid-low-l" class="lid" fill="#20242b" stroke="#9fb4c8" stroke-width="3" stroke-linejoin="round"/>
      </g>
      <g clip-path="url(#rb-eye-clip-r)">
        <g id="iris-r" class="pupil"><circle cx="254" cy="192" r="23" fill="url(#rbIris)"/><circle class="pupil-core" cx="254" cy="192" r="11" fill="#000"/>
          <circle cx="266" cy="178" r="12" fill="#fff"/><circle cx="243" cy="205" r="5" fill="#fff" opacity=".85"/><circle cx="268" cy="203" r="2.6" fill="#fff" opacity=".7"/></g>
        <path id="lid-top-r" class="lid" fill="#20242b" stroke="#9fb4c8" stroke-width="3" stroke-linejoin="round"/><path id="lid-low-r" class="lid" fill="#20242b" stroke="#9fb4c8" stroke-width="3" stroke-linejoin="round"/>
      </g>
      <!-- mouth: a small dark opening with "voice bars", a smile line when closed -->
      <path id="mouth-inner" fill="#1c2026"/>
      <g id="mouth-bars" fill="#38bdf8" opacity="0"><rect x="190" width="4" rx="2"/><rect x="198" width="4" rx="2"/><rect x="206" width="4" rx="2"/></g>
      <path id="lips" fill="none" stroke="#3a3f47" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g>

  <!-- ===== hand cupped to the ear pod ("gapir, eshitmayapman") ===== -->
  <g id="hand" opacity="0">
    <path d="M330 470 C330 400 336 320 356 262 L384 270 C370 330 362 400 364 470 Z" fill="url(#rbArm)"/>
    <circle cx="370" cy="262" r="15" fill="url(#rbDark)"/>
    <g fill="url(#rbArm)" stroke="#9aa3b0" stroke-width="1.2">
      <path d="M362 252 C352 236 350 214 356 196 L368 198 C364 214 366 234 374 248 Z"/>
      <path d="M374 250 C372 230 374 210 382 194 L393 198 C386 214 385 232 386 250 Z"/>
    </g>
    <circle cx="361" cy="197" r="5" fill="url(#rbDark)"/><circle cx="388" cy="196" r="5" fill="url(#rbDark)"/>
  </g>
</svg>`;

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** setAttribute only when the value really changed (the rig writes ~40 attributes per frame). */
const SET = (el, k, v) => { const c = el.__a || (el.__a = {}); v = String(v); if (c[k] !== v) { c[k] = v; el.setAttribute(k, v); } };

export class Avatar {
  #scene; #sceneTr = ''; #frame = 0;
  /** soft | strict | savage — the mentor style picked in the sidebar. */
  style = 'strict';
  state = 'idle';
  emotion = 'neutral';
  anger = 0;
  #el = {};
  #cur = { ...NEUTRAL, open: 0.04, width: 1, round: 0, teeth: 0 };
  #mouthTarget = MOUTH.rest;
  #energy = 0;
  #vocal = null;                // 'laugh' | 'sigh' | 'gasp' | 'scoff' while a vocalization plays
  #inspecting = false;          // an image is being analysed → curious face while thinking
  #cues = [];                   // { name, start, dur }
  #blink = { start: -1e9, dur: 140, next: performance.now() + 800 + Math.random() * 2500, double: false };
  #saccade = { x: 0, y: 0, next: 0 };

  #host;
  constructor(host) {
    this.#host = host;
    host.innerHTML = SVG;
    const q = (s) => host.querySelector(s);
    this.#el = {
      head: q('#head'), body: q('#body'), face: q('#face'), hand: q('#hand'), blush: q('#blush'), flush: q('#flush'),
      browL: q('#brow-l'), browR: q('#brow-r'), earL: q('#ear-l'), earR: q('#ear-r'),
      antenna: q('#antenna'), antennaTip: q('#antenna-tip'), antennaGlow: q('#antenna-glow'),
      chestLight: q('#chest-light'), chestGlow: q('#chest-glow'),
      pupils: host.querySelectorAll('.pupil'), pupilCores: host.querySelectorAll('.pupil-core'),
      lidTopL: q('#lid-top-l'), lidLowL: q('#lid-low-l'), lidTopR: q('#lid-top-r'), lidLowR: q('#lid-low-r'),
      inner: q('#mouth-inner'), lips: q('#lips'), bars: host.querySelectorAll('#mouth-bars rect'), barsG: q('#mouth-bars'),
    };
    requestAnimationFrame(this.#tick);
  }

  // ---------- public API ----------
  setState(s) {
    if (!STATES.includes(s)) { this.setEmotion(s); s = 'speaking'; }   // back-compat: setState('encouraging')
    if (s === 'listening' && this.state !== 'listening') { this.cue('nod'); this.#listenSince = performance.now(); this.#lastVoice = 0; }
    this.state = s;
  }
  setEmotion(e) { if (EMOTIONS.includes(e)) this.emotion = e; }
  setAnger(level) { this.anger = clamp(Number(level) || 0, 0, 10); }
  /** 0..10 — bashfulness (from shyLevel): pink cheeks + eyes avoiding contact. */
  setShy(level) { this.shy = clamp(Number(level) || 0, 0, 10); }
  shy = 0;
  /** Trigger a timed micro-expression (eye_roll, squint, wide_eyes_shock, smirk, brow_furrow, slow_blink, head_shake, nod, brow_raise). */
  cue(name) {
    name = { nod: 'nod_agree' }[name] ?? name;
    const c = CUES[name];
    if (!c) return;
    if (name === 'slow_blink') this.#blink.next = performance.now() + 1200;   // don't double up with a normal blink
    this.#cues.push({ name, start: performance.now(), dur: c.dur });
  }
  clearCues() { this.#cues = []; }
  setMouth(shape) { this.#mouthTarget = MOUTH[shape] || MOUTH.rest; }
  setEnergy(v) { this.#energy = clamp(v, 0, 1); }
  /** Non-verbal vocalization in progress → mouth/face follow audio instead of visemes. */
  setVocal(type) { this.#vocal = type; }
  /**
   * Emphasis on a word, shaped by the CURRENT emotion so the face agrees with the words:
   *   angry / annoyed → brows drive DOWN and in, a forward head jab      mocking → one brow arches
   *   hurt / shy      → inner brows lift (soft, pleading)                  question → both brows up + head tilt
   *   teaching / neutral → a light brow lift and nod
   */
  emphasis(kind = 'stress') {
    this.#flashKind = kind; this.#flash = 1; this.#lastFlash = performance.now();
  }
  /** Blink at the end of a sentence (people blink at phrase boundaries, not mid-word). */
  blinkSoon(delay = 60) { setTimeout(() => { this.#blinkNow = true; }, delay); }
  #blinkNow = false;

  #applyEmphasis(f) {
    const k = this.#flash;
    if (k < 0.02) return;
    const e = this.emotion;
    if (this.#flashKind === 'question') { f.browL += 0.35 * k; f.browR += 0.35 * k; f.tilt += 3 * k; return; }
    if (['angry_flame', 'angry', 'annoyed_cutoff', 'scolding'].includes(e)) {
      f.furrow += 0.55 * k; f.browL -= 0.22 * k; f.browR -= 0.22 * k; f.nod += 2 * k; f.squint += 0.2 * k; return;
    }
    if (['mocking', 'skeptical'].includes(e)) { f.browR += 0.45 * k; f.smileR += 0.15 * k; return; }
    if (['hurt_apologetic', 'apologetic', 'shy_flustered'].includes(e)) { f.furrow -= 0.35 * k; f.browL += 0.1 * k; f.browR += 0.1 * k; return; }
    const big = this.#flashKind === 'exclaim' ? 1.5 : 1;
    f.browL += 0.22 * k * big; f.browR += 0.22 * k * big; f.nod += 1.2 * k * big;
  }

  /** Persistent body orientation: turn -1 (left) .. 1 (right), pitch -1 (up) .. 1 (down). Eased, whole upper body. */
  setBodyLook(turn = 0, pitch = 0) { this.#bodyLook = { turn: clamp(turn, -1, 1), pitch: clamp(pitch, -1, 1) }; }
  /** Lying down / resting: heavy, half-closed eyes. */
  setRest(on) { this.#rest = !!on; }
  /** Sipping tea: lips round onto the piala, eyes close with pleasure. */
  setSip(on) { this.#sip = !!on; if (on) this.setMouth('U'); else this.setMouth('rest'); }
  #bodyLook = { turn: 0, pitch: 0 }; #rest = false; #sip = false;
  // secondary motion / micro-life state
  #hairSpring = { x: 0, v: 0 }; #prevRot = 0; #prevE = 0; #flash = 0; #pupil = 11;
  #flashKind = 'stress'; #lastFlash = 0;
  /** true while real audio plays (loudness-based stress detection); browser voice uses word-level emphasis instead */
  autoEmphasis = false;

  /** Live mic level while listening (0..1, 0 = silence). A pause after speech earns a small "mm-hm" nod. */
  setListenLevel(level) {
    const now = performance.now();
    if (level > 0.08) { this.#voiceSince ||= now; this.#lastVoice = now; return; }
    const spoke = this.#voiceSince && this.#lastVoice - this.#voiceSince > 450;          // a real phrase, not a click
    if (spoke && now - this.#lastVoice > 280 && now - this.#lastNod > 1600 && this.state === 'listening') {
      this.#lastNod = now; this.#voiceSince = 0;
      this.cue('nod_small');
    }
  }
  #voiceSince = 0; #lastVoice = 0; #lastNod = 0; #listenSince = 0;

  /** User attached an image: lean in and examine it until the reply starts. */
  inspect(on = true) { this.#inspecting = on; if (on) this.cue('curious_inspect'); }

  // ---------- frame ----------
  #baseExpression() {
    const speaking = this.state === 'speaking';
    if (this.#vocal === 'laugh') return EXPR.laughing;
    if (this.state === 'thinking' && this.#inspecting) return EXPR.curious;   // looking at an uploaded image
    if (this.#vocal === 'gasp') return EXPR.shocked;
    if (speaking) return EXPR[this.emotion] || EXPR.neutral;
    return EXPR[this.state] || EXPR.idle;
  }

  #tick = () => {
    const now = performance.now();        // one clock for cues, blinks and frames (rAF's timestamp can lag it)
    const c = this.#cur, base = this.#baseExpression();
    const a = this.anger / 10;
    const laughing = this.#vocal === 'laugh' || (this.state === 'speaking' && this.emotion === 'laughing');
    const warm = laughing || this.#inspecting ||
      ['encouraging', 'apologetic', 'curious', 'shy_flustered', 'hurt_apologetic'].includes(this.emotion);

    // 1+2) base expression with anger modulation (anger lingers on the face, even when idle)
    const target = { ...base };
    if (!warm) {
      target.furrow = clamp(target.furrow + 0.6 * a, -1, 1);
      target.browL -= 0.3 * a; target.browR -= 0.3 * a;
      target.lidL -= 0.15 * a; target.lidR -= 0.15 * a;
      target.smileL -= 0.3 * a; target.smileR -= 0.3 * a;
      target.flush = clamp(target.flush + 0.45 * Math.max(0, a - 0.3), 0, 1);
    }
    // the chosen style is part of his character, always visible
    if (!laughing && !this.#sip) {
      if (this.style === 'soft') { target.smileL += 0.28; target.smileR += 0.28; target.furrow -= 0.2; target.browL += 0.1; target.browR += 0.1; target.squint += 0.1; }
      else if (this.style === 'savage') { target.furrow = clamp(target.furrow + 0.5, -1, 1.2); target.browL -= 0.18; target.browR -= 0.18;
        target.smileL -= 0.2; target.smileR -= 0.2; target.squint += 0.18; target.flush = Math.max(target.flush, 0.18); }
      else { target.furrow += 0.12; target.smileL -= 0.06; target.smileR -= 0.06; }
    }
    const sh = this.shy / 10;
    target.blush = clamp(target.blush + sh, 0, 1);
    if (sh > 0.3 && this.#vocal !== 'laugh') { target.lookX += 0.4 * sh; target.lookY += 0.3 * sh; }
    target.turn = this.#bodyLook.turn; target.pitch = this.#bodyLook.pitch;
    if (this.#bodyLook.pitch < 0) { target.browL += 0.35; target.browR += 0.35; }           // looking up lifts the brows
    if (this.#bodyLook.pitch > 0) { target.lidL = Math.min(target.lidL, 0.62); target.lidR = Math.min(target.lidR, 0.62); }   // looking down: lids drop
    if (this.#rest) { target.lidL = Math.min(target.lidL, 0.5); target.lidR = Math.min(target.lidR, 0.5); target.smileL += 0.2; target.smileR += 0.2; }
    if (this.#sip) { target.lidL = 0.35; target.lidR = 0.35; target.browL += 0.25; target.browR += 0.25; }
    if (this.state === 'listening') {
      const quietFor = now - Math.max(this.#lastVoice, this.#listenSince);
      target.hand = now - this.#listenSince > 1000 && quietFor > 1100 ? 1 : 0;     // "louder please" — cup the ear
    }
    for (const k in NEUTRAL) c[k] = lerp(c[k], target[k], k === 'flush' || k === 'blush' ? 0.04 : k === 'hand' ? 0.12 : k === 'turn' || k === 'pitch' ? 0.07 : 0.1);

    // 3) procedural life
    const f = { ...c };                                   // per-frame output (cues are additive on top)
    const t = now / 1000;
    const b = this.#blink;
    if (this.#blinkNow) { this.#blinkNow = false; b.next = 0; }
    if (now > b.next) {
      const slow = this.emotion === 'skeptical' || (this.state === 'thinking' && Math.random() < 0.3);
      b.start = now; b.dur = slow ? 380 : 130 + Math.random() * 40;
      b.double = !slow && Math.random() < 0.15;
      b.next = now + (this.anger > 6 ? 3500 : 1800) + Math.random() * 4200;   // angry stare → fewer blinks
    }
    const bp = (now - b.start) / b.dur;
    if (bp >= 0 && bp <= 1) { const k = Math.sin(bp * Math.PI); f.lidL -= 1.2 * k; f.lidR -= 1.2 * k; }
    else if (b.double && bp > 1.6 && bp <= 2.6) { const k = Math.sin((bp - 1.6) * Math.PI); f.lidL -= 1.2 * k; f.lidR -= 1.2 * k; }

    if (now > this.#saccade.next) {
      const range = this.state === 'listening' ? 0.07 : this.state === 'speaking' ? 0.12 : 0.35;   // talking/listening → eye contact
      this.#saccade = { x: (Math.random() - 0.5) * range, y: (Math.random() - 0.5) * range * 0.6,
                        next: now + 350 + Math.random() * 1600 };
    }
    f.lookX += this.#saccade.x + f.turn * 1.25; f.lookY += this.#saccade.y + f.pitch * 1.15;

    // 4) micro-expressions
    this.#cues = this.#cues.filter((q) => now - q.start < q.dur);
    for (const q of this.#cues) {
      const p = clamp((now - q.start) / q.dur, 0, 1);
      const d = CUES[q.name].f(p, ease(envelope(p)));
      for (const k in d) f[k] += d[k];
    }

    // emphasis: a jump in voice energy = a stressed syllable → quick brow flash + tiny nod
    // Real-audio mode only (Azure): a big loudness jump counts as stress, at most every 700 ms.
    if (this.autoEmphasis && this.state === 'speaking' && this.#energy - this.#prevE > 0.35 && now - this.#lastFlash > 700)
      this.emphasis('stress');
    this.#prevE = this.#energy;
    this.#flash *= 0.9;
    this.#applyEmphasis(f);

    // 5) mouth
    const m = this.#mouthTarget, e = this.#energy;
    let open, width = m.width, round = m.round, teeth = m.teeth || 0;
    if (this.#vocal === 'laugh') { open = 0.15 + e * 0.95; width = 1.15; round = 0; teeth = 1; }
    else if (this.#vocal === 'gasp') { open = 0.3 + e * 0.6; width = 0.75; round = 0.7; }
    else if (this.#vocal === 'sigh') { open = 0.12 + e * 0.35; width = 0.9; round = 0.3; }
    else if (this.#vocal === 'scoff') { open = e * 0.25; width = 1.05; }
    else if (this.state === 'speaking') open = m.open * (0.7 + 0.6 * e);
    else open = m.open;
    open = Math.max(open, f.jaw);
    c.open = lerp(c.open, open, 0.45);
    c.width = lerp(c.width, width, 0.4);
    c.round = lerp(c.round, round, 0.4);
    c.teeth = lerp(c.teeth, teeth || (c.open > 0.25 && c.round < 0.5 ? 1 : 0), 0.4);

    // head motion: breathing sway + tilt + nod + shake + lean; laughter shakes the head with the audio
    const laughBob = laughing ? e * 4 * Math.sin(t * 18) : 0;
    const speechBob = this.state === 'speaking' && !laughing ? e * 2 * Math.sin(t * 9) : 0;
    const dy = f.nod + f.lean + laughBob + speechBob + Math.sin(t * 1.6) * 1.2;
    const rot = f.tilt + Math.sin(t * 0.7) * 1.2 + f.shake;
    const sc = 1 + clamp(f.fwd, 0, 1.5) * 0.045;                      // lean in = slightly bigger, a bit lower
    // Idle (not speaking / listening / laughing): the face moves slowly → draw every 2nd frame (30 fps). The maths above
    // still runs every frame, so blinks and transitions keep their speed; only the expensive repaint is halved.
    this.#frame = (this.#frame + 1) | 0;
    if (this.state === 'idle' && !this.#vocal && !laughing && (this.#frame & 1)) { requestAnimationFrame(this.#tick); return; }
    // whole-body look: a 3/4 turn (narrower, shifted, sheared body + head) · bow forward to look down · chin up to look up
    const at = Math.abs(f.turn), down = Math.max(0, f.pitch), up = Math.max(0, -f.pitch);
    SET(this.#el.head, 'transform',
      `translate(${(f.shake * 0.5 + f.turn * 18).toFixed(2)} ${(dy + f.fwd * 4 + down * 26 - up * 8).toFixed(2)}) rotate(${(rot + f.turn * 4).toFixed(2)} 200 320) `
      + `translate(200 320) scale(${(sc * (1 - 0.1 * at) * (1 - 0.03 * down)).toFixed(3)} ${(sc * (1 - 0.06 * up) * (1 - 0.03 * down)).toFixed(3)}) translate(-200 -320)`);
    // The body turns around its base (y=460): narrower + a little skew; the angle is chosen so the neck top moves
    // exactly as far as the head (head 18 · base 8 → 10 units over 168) — the neck never separates from the head.
    const skew = -Math.atan(10 * f.turn / 168) * 180 / Math.PI;
    SET(this.#el.body, 'transform', `translate(${(f.turn * 8).toFixed(2)} ${(Math.sin(t * 1.6) * 1.5 + (laughing ? e * 1.5 : 0) + down * 12).toFixed(2)}) `
      + `translate(200 460) skewX(${skew.toFixed(2)}) scale(${(1 - 0.14 * at).toFixed(3)} ${(1 + Math.sin(t * 1.6) * 0.006 - down * 0.05).toFixed(4)}) translate(-200 -460)`);
    // the face slides inside the head (3/4 view); bowing shows more of the crown, looking up more of the chin
    SET(this.#el.face, 'transform', `translate(${(f.turn * 10).toFixed(2)} ${(down * 12 - up * 7).toFixed(2)})`);

    const hd = clamp(f.hand, 0, 1);
    SET(this.#el.hand, 'opacity', '0');    // no hand-to-ear: the green listening ring already says "I'm listening"
    SET(this.#el.hand, 'transform', `translate(${(rot * 0.6).toFixed(1)} ${((1 - hd) * 240 + dy * 0.6).toFixed(1)})`);
    this.#life(f, c, t, rot, laughing);
    this.#drawBrows(f);
    this.#drawEyes(f);
    SET(this.#el.flush, 'opacity', clamp(f.flush, 0, 1).toFixed(2));
    SET(this.#el.blush, 'opacity', clamp(Math.max(f.blush, 0.35 - f.flush), 0, 1).toFixed(2));
    this.#drawMouth(c, f);
    requestAnimationFrame(this.#tick);
  };

  /** Mood colour of the antenna + chest light: listening green, thinking amber, angry red, shy pink, talking cyan. */
  #moodColor(f) {
    if (f.flush > 0.35 || ['angry_flame', 'angry', 'scolding', 'annoyed_cutoff'].includes(this.emotion) && this.state === 'speaking') return '#ef4444';
    if (f.blush > 0.35 || this.emotion === 'shy_flustered' && this.state === 'speaking') return '#f472b6';
    if (this.state === 'listening') return '#34d399';
    if (this.state === 'thinking') return '#fbbf24';
    if (this.state === 'speaking') return this.emotion === 'laughing' ? '#facc15' : '#38bdf8';
    return '#93c5fd';
  }

  /** Secondary motion: ear pods follow the turn, the antenna springs and glows, the chest light pulses with the voice. */
  #life(f, c, t, rot, laughing) {
    const el = this.#el;
    const tl = clamp(f.turn, -1, 1);
    // turning to the viewer's right (turn>0) shows the left pod and hides the right one behind the head
    SET(el.earL, 'transform', `translate(${(tl * 4).toFixed(2)} 0) translate(56 0) scale(${(1 + 0.25 * tl).toFixed(3)} 1) translate(-56 0)`);
    SET(el.earR, 'transform', `translate(${(tl * 4).toFixed(2)} 0) translate(344 0) scale(${(1 - 0.25 * tl).toFixed(3)} 1) translate(-344 0)`);
    // antenna: a spring lagging behind the head + a bounce while talking
    const sp = this.#hairSpring, vel = rot - this.#prevRot;
    this.#prevRot = rot;
    sp.v += (-sp.x * 0.12) - sp.v * 0.16 - vel * 1.4;
    sp.x += sp.v;
    const talk = this.state === 'speaking' ? this.#energy : 0;
    const ang = clamp(sp.x, -9, 9) + Math.sin(t * 1.1) * 1.2 + Math.sin(t * 13) * talk * 2.5 + (laughing ? Math.sin(t * 18) * 4 : 0);
    SET(el.antenna, 'transform', `rotate(${ang.toFixed(2)} 200 72)`);
    const col = this.#moodColor(f);
    SET(el.antennaTip, 'fill', col); SET(el.antennaGlow, 'fill', col);
    SET(el.chestLight, 'fill', col); SET(el.chestGlow, 'fill', col);
    const pulse = this.state === 'speaking' ? 0.35 + this.#energy * 0.65 : 0.25 + Math.sin(t * 2) * 0.1;
    SET(el.antennaGlow, 'opacity', (0.2 + pulse * 0.45).toFixed(2));
    SET(el.antennaGlow, 'r', (14 + pulse * 8).toFixed(1));
    SET(el.chestGlow, 'opacity', (0.15 + pulse * 0.5).toFixed(2));
    SET(el.chestGlow, 'r', (14 + pulse * 10).toFixed(1));
    // pupils: wider when listening / shy / interested, tighter when angry or shocked
    const want = 11 * (this.state === 'listening' ? 1.12 : 1)
      * ({ angry_flame: 0.8, angry: 0.84, shocked: 0.72, shy_flustered: 1.18, laughing: 1.06, curious: 1.12 }[this.emotion] ?? 1)
      * (1 + Math.sin(t * 0.9) * 0.03);
    this.#pupil = lerp(this.#pupil, want, 0.06);
    el.pupilCores.forEach((p) => SET(p, 'r', this.#pupil.toFixed(2)));
    // background parallax (only the background layer moves — composited)
    const breath = (Math.sin(t * 1.6) + 1) / 2;
    this.#scene ??= this.#host.closest?.('.call-card')?.querySelector('.scene') ?? null;
    if (this.#scene) {
      const tr = `translate3d(${(f.turn * -12).toFixed(1)}px, ${(breath * -1.5).toFixed(1)}px, 0)`;
      if (tr !== this.#sceneTr) { this.#sceneTr = tr; this.#scene.style.transform = tr; }
    }
  }

  /** LED brows above the eyes: raise = surprise/question, furrow = inner ends down (anger) or up (sad). */
  #drawBrows(f) {
    const fu = clamp(f.furrow, -1, 1.2);
    const brow = (outerX, innerX, y, raise) => {
      const oy = y - raise * 13;
      const iy = y - raise * 10 + fu * 6;
      const mx = (outerX + innerX) / 2, my = Math.min(oy, iy) - 7 + fu * 2;
      return `M${outerX} ${oy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${innerX} ${iy.toFixed(1)}`;
    };
    SET(this.#el.browL, 'd', brow(124, 168, 122, f.browL));
    SET(this.#el.browR, 'd', brow(276, 232, 122, f.browR));
  }

  /** Big glossy eyes: the iris + highlights look around; dark shutter lids blink, squint, slant with the mood. */
  #drawEyes(f) {
    const lx = clamp(f.lookX, -1.4, 1.4) * 9, ly = clamp(f.lookY, -1.4, 1.4) * 7;
    this.#el.pupils.forEach((p) => SET(p, 'transform', `translate(${lx.toFixed(2)} ${ly.toFixed(2)})`));
    const fu = clamp(f.furrow, -1, 1.2), smile = clamp((f.smileL + f.smileR) / 2, 0, 1.2);
    const R = 37, cy = 192;
    const eye = (top, low, cx, lid, innerSide) => {
      const closed = clamp(1 - lid, 0, 1);
      const edge = cy - R - 2 + closed * (2 * R + 4) + clamp(f.squint, 0, 1) * R * 0.22;
      const tilt = fu > 0 ? Math.max(0, fu - 0.35) * 16 : fu * 6;   // only real anger slants the lids — friendly otherwise
      const yIn = edge + tilt, yOut = edge - tilt * 0.35;
      const [yL, yR] = innerSide > 0 ? [yOut, yIn] : [yIn, yOut];
      const x0 = cx - R - 6, x1 = cx + R + 6, top0 = cy - R - 20;
      SET(top, 'd', `M${x0} ${top0} L${x1} ${top0} L${x1} ${yR.toFixed(1)} Q${cx} ${((yL + yR) / 2 + 3).toFixed(1)} ${x0} ${yL.toFixed(1)} Z`);
      // lower lid rises for a squint / a happy smile (a little arc, like smiling eyes)
      const lowEdge = cy + R + 2 - clamp(f.squint, 0, 1) * R * 0.55 - smile * R * 0.28;
      const arc = smile * 9;
      const bot0 = cy + R + 20;
      SET(low, 'd', `M${x0} ${bot0} L${x0} ${lowEdge.toFixed(1)} Q${cx} ${(lowEdge - arc).toFixed(1)} ${x1} ${lowEdge.toFixed(1)} L${x1} ${bot0} Z`);
    };
    eye(this.#el.lidTopL, this.#el.lidLowL, 146, f.lidL, +1);   // left eye: inner corner on its right
    eye(this.#el.lidTopR, this.#el.lidLowR, 254, f.lidR, -1);
  }

  /** A small robot mouth: a smile line when closed; an opening with "voice bars" that dance while it speaks. */
  #drawMouth(c, f) {
    const cx = 200, cy = 262;
    const w = 24 * c.width * (1 - 0.25 * c.round);
    const h = 22 * c.open;
    const corner = (s) => -clamp(s, -1, 1.3) * 7 * (1 - c.open * 0.5);
    const ly = cy + corner(f.smileL), ry = cy + corner(f.smileR);
    const kind = 0.3 * (1 - clamp(this.anger / 10, 0, 1));         // Teacher is kind by nature: a little smile
    const avg = (f.smileL + f.smileR) / 2 + kind;
    const xL = (cx - w).toFixed(1), xR = (cx + w).toFixed(1);
    if (h < 2.5) {
      SET(this.#el.inner, 'd', '');
      SET(this.#el.lips, 'd', `M${xL} ${(ly - kind * 4).toFixed(1)} Q${cx} ${(cy + 4 + avg * 9).toFixed(1)} ${xR} ${(ry - kind * 4).toFixed(1)}`);
      SET(this.#el.barsG, 'opacity', '0');
      return;
    }
    const up = 2 + h * 0.25, low = 2 + h + Math.max(0, avg) * 2;
    const opening = `M${xL} ${ly.toFixed(1)} Q${cx} ${(cy - up).toFixed(1)} ${xR} ${ry.toFixed(1)} Q${cx} ${(cy + low).toFixed(1)} ${xL} ${ly.toFixed(1)} Z`;
    SET(this.#el.inner, 'd', opening);
    SET(this.#el.lips, 'd', opening);
    const t = performance.now() / 1000, e = this.#energy;
    const mid = cy + (low - up) / 2, room = Math.max(2, (low + up) * 0.55);
    this.#el.bars.forEach((r, i) => {
      const bh = Math.max(2, room * (0.35 + 0.65 * Math.abs(Math.sin(t * (9 + i * 3) + i)) * (0.4 + e)));
      SET(r, 'height', Math.min(room, bh).toFixed(1));
      SET(r, 'y', (mid - Math.min(room, bh) / 2).toFixed(1));
    });
    SET(this.#el.barsG, 'opacity', '0');   // no 'voice bars': they poked out of a narrow mouth — a clean dark opening reads better
  }
}
