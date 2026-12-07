import { placementTest, openCoursePlan, LESSON_CHIPS } from './school.js';
import * as auth from './api.js';
import { Avatar } from './avatar.js';
import { SpeechPlayer } from './lipsync.js';
import { Recorder } from './recorder.js';
import { bindPushToTalk } from './ptt.js';
import { Sidebar, longDate, shortDate, localISO } from './sidebar.js';
import { SeasonDirector } from './season.js';
import { CatDirector } from './cat.js';
import { MentorController, MOOD_LABEL } from './mentor.js';
import { StageController } from './stage.js';
import { ListeningController } from './listen.js';
import { BodyDirector } from './body.js';
import { BrowserStt } from './stt-browser.js';
import { Board, lightbox } from './board.js';
import { Attachments } from './media.js';
import { renderVariations } from './imagefx.js';
import { QuizTimer } from './quiz.js';
import { NotebookPanel } from './notebook.js';
import { MicTest } from './mictest.js';
import { HomeworkPanel } from './homework.js';

const $ = (id) => document.getElementById(id);
const TOUCH = matchMedia('(pointer: coarse)').matches;           // phones/tablets have no Space key
const STATUS = TOUCH ? {
  idle: 'Gapirish uchun mikrofon tugmasini bosib turing',
  listening: "Tinglayapman… gapingiz tugagach tugmani qo'yib yuboring",
  thinking: "O'ylayapman…",
  speaking: "Teacher gapiryapti — to'xtatish uchun mikrofonni bosing",
} : {
  idle: 'Gapirish uchun <kbd>Space</kbd> tugmasini bosib turing',
  listening: "Tinglayapman… <kbd>Space</kbd>ni gapingiz tugagach qo'yib yuboring",
  thinking: "O'ylayapman…",
  speaking: "Teacher gapiryapti — to'xtatish uchun <kbd>Space</kbd>",
};
const EMOTION_LABEL = { encouraging: 'ruhlantirish', explaining: 'tushuntirish', thinking: 'o\'ylash', laughing: 'kulish',
  angry: 'jahl', scolding: 'urishish', shocked: 'hayrat', skeptical: 'shubha',
  mocking: 'masxara', shy_flustered: 'uyalish', angry_flame: '🔥 jahl', hurt_apologetic: 'uzr', teaching: 'dars' };

let avatar, player, recorder, hub, sidebar, mentor, stage, board, quiz, attachments, language = 'uz-UZ';
let notebook;
let homework;
let activeSubject = null;      // 'english' | 'russian' — the language being learned
let lastUserBubble = null;
let listener = null;
let turnStartedAt = 0;          // Space released → first audio (shown as ⚡ latency)
/** STT language for the student's voice: chat in Uzbek, but answer English drills in English. */
let micLang = (() => { try { return localStorage.getItem('ustoz.lang') || 'auto'; } catch { return 'auto'; } })();
let replyLang = null;          // the language Ustoz answers in this turn (from the reply header)
let pttHeld = false;
let body = null;               // whole-body director (sit / lie / tea / look)
let browserStt = null;         // free browser speech recognizer when the server has no STT key
let pendingBarrier = null;     // { segment, promise } — hold that speech segment until the body action finishes           // Space/mic is physically held — guards the async mic start (permission prompt)
let missedTalks = 0;         // Space held but nothing heard, in a row (2nd time → mic test hint)
let quizAnswer = null;      // { quizId, answerDelayMs } attached to the next turn
/** The conversation every new Space/typed turn is attached to: today's, or an older day being continued. */
let active = null;          // { id, date, isToday, title, messageCount, language }
let loadSeq = 0;            // ignores out-of-order loads when the user clicks days quickly
let activeStream = null;
let assistantBubble = null;

// ---------------- State controller ----------------
const PRESENCE = { idle: 'onlayn', listening: 'tinglayapti…', thinking: "o'ylayapti…", speaking: 'gapiryapti' };
function setState(s) {
  avatar.setState(s);
  $('avatar-wrap').dataset.state = s;
  $('avatar-wrap').dataset.emotion = s === 'speaking' ? avatar.emotion : '';
  $('status').innerHTML = STATUS[s] ?? '';
  $('presence').textContent = PRESENCE[s] ?? '';
}

// ---------------- Boot ----------------
async function boot() {
  const user = await auth.refresh().catch(() => null);
  if (user) return enterApp(user);
  $('login-view').hidden = false;
  try {
    if (sessionStorage.getItem('ustoz.authLost')) {
      sessionStorage.removeItem('ustoz.authLost');
      $('login-error').textContent = 'Sessiya muddati tugadi — iltimos, qayta kiring.';
    }
  } catch { /* private mode */ }
}
// The session is really over (refresh token expired or revoked): back to the login page, with a clear message.
window.addEventListener('ustoz:auth-lost', () => {
  try { sessionStorage.setItem('ustoz.authLost', '1'); } catch { /* ignore */ }
  location.reload();
});

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('login-error').textContent = '';
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try { await enterApp(await auth.login(f.get('username'), f.get('password'))); }
  catch (err) { $('login-error').textContent = err.message; }
  finally { btn.disabled = false; }
});

$('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $('register-error').textContent = '';
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try { await enterApp(await auth.register(f.get('name'), f.get('username'), f.get('password'), f.get('website') || '')); }
  catch (err) { $('register-error').textContent = err.message; }
  finally { btn.disabled = false; }
});
$('to-register').onclick = (e) => { e.preventDefault(); $('login-form').hidden = true; $('register-form').hidden = false; $('register-form').querySelector('[name=name]').focus(); };
$('to-login').onclick = (e) => { e.preventDefault(); $('register-form').hidden = true; $('login-form').hidden = false; };

// Getting-to-know talk: Teacher asks "o'g'il bolamisiz yoki qiz bola?" → on-screen answer buttons too.
let onboardingStep = 4;
function showGenderChips(step) {
  onboardingStep = step ?? 4;
  $('gender-chips').hidden = onboardingStep !== 2;
}
$('gender-chips').addEventListener('click', (e) => {
  const g = e.target.closest('button')?.dataset.g;
  if (!g) return;
  $('gender-chips').hidden = true;
  if (g !== 'skip') auth.api('/api/me/profile', { method: 'PUT', body: JSON.stringify({ gender: g }) }).catch(() => {});
  $('text-input').value = g === 'male' ? 'O\'g\'il bolaman' : g === 'female' ? 'Qiz bolaman' : 'Keyinroq';
  $('text-form').requestSubmit();
});

let entered = false;
async function enterApp(user) {
  if (entered) return;                                 // a double click must not start two avatars / two hubs
  entered = true;
  onboardingStep = user.onboardingStep ?? 4;
  activeSubject = user.activeSubject ?? null;
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  language = user.language;
  $('lang-select').value = language;

  avatar = new Avatar($('avatar'));
  player = new SpeechPlayer(avatar);
  player.onVoiceNote = (note, name) => {
    try { if (localStorage.getItem('ustoz.voiceNote.' + note)) return; localStorage.setItem('ustoz.voiceNote.' + note, '1'); } catch { /* ignore */ }
    sysMsg({
    'uz-via-ru': "🔊 Bu brauzerda o'zbek ovozi yo'q — o'zbekcha gaplar ruscha talaffuz bilan o'qiladi.",
    'uz-via-tr': "🔊 Bu brauzerda o'zbek ovozi yo'q — o'zbekcha gaplar turkcha talaffuz bilan o'qiladi.",
    'no-voices': "🔇 Bu brauzerda birorta ham ovoz topilmadi — Teacher faqat yozuv bilan javob beradi. Chrome yoki Edge'da oching.",
    'other-voice': `🔊 Bu til uchun ovoz yo'q — boshqa ovoz ishlatilyapti (${name}).`,
  }[note] ?? note);
  };
  recorder = new Recorder();                        // must exist before ListeningController wires onLevel
  stage = new StageController({ avatarWrap: $('avatar-wrap'), pill: $('topic-pill') });
  listener = new ListeningController({ avatar, recorder, avatarWrap: $('avatar-wrap'), clockEl: $('rec-clock'), waveCanvas: $('wave') });
  mentor = new MentorController(avatar, stage, { meter: $('anger-meter'), meterLabel: $('anger-label') });
  player.onChunkStart = (item) => {
    if (turnStartedAt) {                             // end-to-end: release → first audible sound
      turnStartedAt = 0;
    }
    mentor.onChunkStart(item);                       // per-segment emotion + timed facial cues
    $('avatar-wrap').dataset.state = 'speaking';
    $('avatar-wrap').dataset.emotion = avatar.emotion;
    $('status').innerHTML = STATUS.speaking;
    $('presence').textContent = PRESENCE.speaking;
    $('caption').textContent = MentorController.displayText(item);
    board.pulse(item.text);                          // highlight words light up as they are spoken
  };
  player.onIdle = () => {
    if (!activeStream) { setState('idle'); $('caption').textContent = ''; mentor.onReplyEnd(); }
    maybeStartQuiz();                                // countdown only once Ustoz has finished asking
  };
  board = new Board($('board'));
  mentor.onMood = (m) => {
    $('mood-chip').hidden = m === 'neutral';
    $('mood-chip').dataset.mood = m;
    $('mood-chip').textContent = MOOD_LABEL[m] ?? m;
  };
  attachments = new Attachments({
    tray: $('att-tray'), dropTarget: $('app-view'), fileInput: $('file-input'), button: $('attach-btn'),
    getSessionId: () => active?.id ?? null,
  });
  attachments.onAdded = () => { avatar.cue('curious_inspect'); };   // Ustoz leans in to look
  attachments.onError = (m) => sysMsg(m);
  body = new BodyDirector({ card: $('call-card'), avatarWrap: $('avatar-wrap'), avatar, player });
  try {                                                                                           // decoration only
    const home = new SeasonDirector($('call-card'), $('season-btn'));
    body.home = home;
    body.cat = new CatDirector(document.querySelector('#call-card .cat-layer'), { canWander: () => !home.curtainsClosed });
  } catch (e) { console.warn('home', e); }
  quiz = new QuizTimer($('quiz'));
  renderMicLang();
  setState('idle');

  sidebar = new Sidebar({
    app: $('app-view'),
    fetchPage: (before) => auth.api(`/api/conversations${before ? `?before=${encodeURIComponent(before)}` : ''}`),
    onSelect: (id) => openConversation(id),
    onRename: (id, title) => auth.api(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
    onDelete: async (id) => {
      await auth.api(`/api/conversations/${id}`, { method: 'DELETE' });
      if (active?.id === id) await openToday();
    },
    fetchNotebooks: () => auth.api('/api/notebooks'),
    onOpenNotebook: (id) => { homework.close(); notebook.open(id).then(() => sidebar.setActiveNotebook(id), () => sysMsg("Bloknot ochilmadi.", 'error')); },
  });
  homework = new HomeworkPanel($('homework'));
  homework.onCount = (n) => { $('hw-badge').hidden = !n; $('hw-badge').textContent = n; $('hw-count').textContent = n; };
  homework.refreshCount();
  if (!activeSubject) setTimeout(openSubjectPicker, 600);    // first lesson: which language, which level
  notebook = new NotebookPanel($('notebook'));
  notebook.onSaved = () => sidebar.refreshNotebooks();
  notebook.onClosed = () => { sidebar.setActiveNotebook(null); };
  sidebar.refreshNotebooks();

  hub = new signalR.HubConnectionBuilder()
    .withUrl(`/hubs/ustoz?tz=${encodeURIComponent(auth.timeZone())}`, { accessTokenFactory: () => auth.token() })
    .withAutomaticReconnect()
    .configureLogging(signalR.LogLevel.Warning)
    .build();
  hub.onreconnecting(() => sysMsg('Aloqa uzildi, qayta ulanmoqda…'));
  hub.onreconnected(() => sysMsg('Aloqa tiklandi ✅'));
  hub.onclose(() => { setState('idle'); sysMsg("Server bilan aloqa uzildi. Qayta ulanyapman…", 'error'); reconnectHub(); });
  try { await hub.start(); }
  catch { sysMsg("Serverga ulanib bo'lmadi. Qayta urinyapman…", 'error'); reconnectHub(); }

  bindPushToTalk({ onStart: startListening, onStop: stopListening, button: $('ptt-button') });
  try { await openToday(); }
  catch { sysMsg("Suhbatni ochib bo'lmadi — sahifani yangilang (F5).", 'error'); }
  loadMentor();
  fetch('/api/health').then((r) => r.json()).then((h) => {
    if (h.stt === 'none' && BrowserStt.supported) {
      browserStt = new BrowserStt((text) => { $('caption').textContent = text ? `🎙 ${text}` : ''; });
    } else if (h.stt === 'none') {
      sysMsg("Bu brauzerda bepul nutqni tanish yo'q — Chrome yoki Edge'ni ishlating (yoki yozib yuboring).");
    }
    console.info(`Teacher AI — STT: ${h.stt} · LLM: ${h.llm} · TTS: ${h.tts}`);   // diagnostics only (not shown in UI)
  }).catch(() => { /* diagnostics only */ });
}

// ---------------- Active conversation ----------------
/** Get-or-create today's thread (server decides "today" in the user's time zone). */
async function openToday() {
  interrupt();
  const seq = ++loadSeq;
  const detail = await auth.api('/api/conversations/today', { method: 'POST' });
  if (seq !== loadSeq) return;
  showConversation(detail);
  await sidebar.refresh();
  sidebar.setActive(active.id);
}

/** "Yangi chat": a fresh, empty conversation (Gemini-style). */
async function openNewChat() {
  interrupt();
  const seq = ++loadSeq;
  const detail = await auth.api('/api/conversations', { method: 'POST' });
  if (seq !== loadSeq) return;
  showConversation(detail);
  await sidebar.refresh();
  sidebar.setActive(active.id);
}

/** Open any past (or today's) day: load its full history and make it the active session. */
async function openConversation(id) {
  if (active?.id === id) return;
  interrupt();
  active = null;                                   // nothing can be sent into a chat that isn't on screen yet
  const seq = ++loadSeq;
  $('messages').replaceChildren(loadingRow());
  try {
    const detail = await auth.api(`/api/conversations/${id}/messages`);
    if (seq !== loadSeq) return;
    showConversation(detail);
    sidebar.setActive(id);
  } catch (e) {
    if (seq === loadSeq) { sysMsg('Suhbatni yuklab bo\'lmadi.'); }
  }
}

function showConversation({ conversation: c, messages }) {
  active = { ...c };
  $('messages').replaceChildren();
  for (const m of messages) bubble(m.role, m.content, m);
  renderWelcome();
  quiz.reset();
  const lastBoard = [...messages].reverse().map((m) => { try { return JSON.parse(m.meta || 'null')?.board; } catch { return null; } })
    .find(Boolean);
  if (lastBoard) board.show(lastBoard, { animate: false }); else board.hide();
  const lastTopic = [...messages].reverse().map((m) => { try { return JSON.parse(m.meta || 'null')?.pivotToTopic; } catch { return null; } })
    .find(Boolean);
  if (lastTopic) stage.setTopic(lastTopic); else stage.clearTopic();
  renderHeader();
  setState('idle');
  $('caption').textContent = '';
}

function renderHeader() {
  const today = sidebar.today ?? localISO();
  $('chat-date').textContent = longDate(active.date);
  $('resume-badge').hidden = active.isToday;
  $('day-title').textContent = active.isToday ? '' : `${shortDate(active.date, today)} suhbati`;
  const chalk = document.getElementById('chalk-date');
  if (chalk) {
    const [y, m, d] = String(active.date).split('-').map(Number);
    chalk.dataset.date = d && m ? `${y}-${m}-${d}` : '';
    chalk.textContent = boardDate(chalk.dataset.date);
  }
}

/** Tab left open past midnight on "today" → move to the new day before the next turn. */
async function ensureFreshToday() {
  if (active?.isToday && active.date !== localISO()) {
    await openToday();
    sysMsg('Yangi kun boshlandi — bugungi suhbat ochildi.');
  }
}

// ---------------- Push-to-talk flow ----------------
async function startListening() {
  pttHeld = true;
  if (quiz.pending) quizAnswer = quiz.lockIn();    // answering the pop-quiz: freeze the clock now
  // barge-in only stops what is being SAID; a turn still being prepared (e.g. "Darsni yakunlash") is not thrown away
  // by a press — it's cancelled only if the press turns out to be a real new utterance (runTurn replaces it)
  if (activeStream && avatar.state === 'thinking') player.stop(); else interrupt();
  player.unlock();                                 // inside the key gesture → audio output allowed everywhere
  try {
    const firstTime = !recorder.ready;
    await listener.start();                        // active_listening pose + live mic ring
    browserStt?.start(sttLang());                  // free browser STT runs alongside (text only is sent)
    if (!pttHeld) {                                // released while the browser was asking for mic permission
      listener.stop();
      browserStt?.abort();
      setState('idle');
      if (firstTime) $('status').innerHTML = 'Mikrofon tayyor ✅ Endi <kbd>Space</kbd> ni bosib turib gapiring';
      return;
    }
    setState('listening');
  } catch (e) {
    sysMsg('Mikrofonga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering.');
    setState('idle');
  }
}

async function stopListening() {
  pttHeld = false;
  if (avatar.state !== 'listening') return;
  let { verdict, rec } = listener.stop();
  turnStartedAt = performance.now();
  await ensureFreshToday();

  // The browser's recogniser is the real judge: if it understood words, a quiet mic must not throw them away.
  let heard = '';
  if (browserStt) {
    heard = await browserStt.stop();
    $('caption').textContent = '';
    if (heard) verdict = 'ok';
  }
  if (verdict !== 'ok') {
    // Nothing usable was heard. That is usually the mic (too quiet, wrong device) or a quick tap — not the student's
    // fault, so Teacher doesn't scold and anger doesn't grow: a calm hint, and the mic test after a second miss.
    if (quizAnswer) quiz.unlock();                 // not an answer: the countdown goes on
    quizAnswer = null;
    missedTalks = verdict === 'silent' ? missedTalks + 1 : missedTalks;
    setState(activeStream ? 'thinking' : 'idle');   // a turn still on its way keeps going
    avatar.cue('slow_blink');
    $('status').innerHTML = verdict === 'silent'
      ? "Ovozingiz eshitilmadi — mikrofonga yaqinroq, balandroq gapiring."
      : "Juda qisqa bosildi — <kbd>Space</kbd> ni gapirib bo'lguningizcha bosib turing.";
    if (verdict === 'silent' && missedTalks === 2)
      sysMsg("🎙 Ovozingiz ikki marta eshitilmadi. Chap pastdagi «Mikrofon» tugmasi bilan mikrofonni tekshirib ko'ring " +
             "yoki savolingizni yozib yuboring.");
    return;
  }
  missedTalks = 0;
  setState('thinking');                            // instant feedback: no frozen dead air
  if (browserStt) {
    const text = heard;
    if (!text) {                                   // nothing recognised → tell WHY instead of sending an empty turn
      sysMsg(sttProblem(browserStt.lastError));
      setState('idle');
      return;
    }
    await uploadsSettled();
    runTurn('AskTranscript', text, turnOptions(attachments.take(), rec));   // server applies the cut-off guard
    return;
  }
  await uploadsSettled();
  runTurn('Ask', rec.wavBase64, turnOptions(attachments.take(), rec));
}

/** Human explanation of a browser speech-recognition failure. */
function sttProblem(err) {
  return `${sttProblemText(err)} 👉 Aniq sababni bilish uchun chap pastdagi «🎙 Mikrofon» tugmasini bosing.`;
}
function sttProblemText(err) {
  const lang = { 'uz-UZ': "o'zbek", 'ru-RU': 'rus', 'en-US': 'ingliz' }[sttLang()] || sttLang();
  switch (err) {
    case 'not-allowed': case 'service-not-allowed':
      return "🎙 Brauzer mikrofonga ruxsat bermadi. Manzil satridagi 🔒 belgisini bosing → Mikrofon → Ruxsat berish, so'ng sahifani yangilang.";
    case 'network':
      return "🌐 Nutqni tanish internet orqali ishlaydi, lekin ulanib bo'lmadi. Internetni tekshiring. Brave, Opera, Yandex brauzerlarida bu ishlamaydi — Google Chrome yoki Microsoft Edge'da oching.";
    case 'language-not-supported':
      return `Bu brauzer ${lang} tilidagi nutqni tanimaydi. Tepada boshqa tilni (RU / EN) tanlang yoki Chrome / Edge'da oching.`;
    case 'audio-capture':
      return "🎙 Mikrofon topilmadi yoki boshqa dastur (Zoom, Telegram qo'ng'irog'i…) band qilgan. Uni yopib, qayta urinib ko'ring.";
    default:
      return `🎙 Ovozingiz eshitilmadi (${lang} tilida tinglayapman). Space'ni bosib turib, 1–2 soniya aniq gapiring, keyin qo'yib yuboring. ` +
             "Mikrofon to'g'ri tanlanganini tekshiring: Windows → Sozlamalar → Tovush → Kirish.";
  }
}

/** Browser STT needs a fixed language: the chosen one, or the interface language in "Avto" mode. */
function sttLang() { return micLang !== 'auto' ? micLang : (language || 'uz-UZ'); }

$('text-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await uploadsSettled();
  const images = attachments.take();
  const text = $('text-input').value.trim();
  if (!text && !images.length) return;
  $('text-input').value = '';
  // keep the cursor in the field: the next message can be typed right away (Esc leaves it → Space = talk)
  if (quiz.pending) quizAnswer = quiz.lockIn();
  interrupt();
  player.unlock();
  turnStartedAt = performance.now();
  await ensureFreshToday();
  lastUserBubble = bubble('user', text || '(rasm)', { createdAt: new Date().toISOString(),
    attachments: images.map((i) => ({ url: i.localUrl })) });
  setState('thinking');
  runTurn('AskText', text, turnOptions(images));
});

function interrupt() {
  if (activeStream) { activeStream.dispose(); activeStream = null; setTurnBusy(false); resetInspect(); }
  if (quiz?.running && !quizAnswer) quiz.reset();          // leaving mid-quiz (new day etc.) cancels it
  player?.stop();
  mentor?.interrupt();
}

/** Options for Ask/AskText: quiz answer timing + the language the student spoke in. */
function turnOptions(images = [], rec = null) {
  const o = {
    quizId: quizAnswer?.quizId ?? null, answerDelayMs: quizAnswer?.answerDelayMs ?? null,
    attachmentIds: images.map((i) => i.id),
    // client voice stats → server-side "chala gap" check
    clientDurationMs: rec?.durationMs ?? null, voicedMs: rec?.voicedMs ?? null, clippedEnd: !!rec?.clippedEnd,
    posture: body?.posture ?? 'stand',
    scene: sceneState(),
    speechLanguage: browserStt ? sttLang() : micLang,
  };
  quizAnswer = null;
  if (images.length) { avatar.inspect(true); $('avatar-wrap').dataset.inspecting = 'true'; }   // examine while thinking
  return o;
}

/** What Teacher can "see" in its home right now — so "derazangdan nima ko'rinyapti?" gets a true answer. */
function sceneState() {
  const card = $('call-card');
  const shown = (sel) => { const el = card.querySelector(sel); return !!el && getComputedStyle(el).display !== 'none'; };
  return {
    season: card.dataset.season ?? null, dayTime: card.dataset.daytime ?? null,
    curtainsClosed: card.classList.contains('curtains-closed'),
    cat: body?.cat?.spot ?? null, hat: shown('#avatar .acc-hat'), scarf: shown('#avatar .acc-scarf'),
  };
}

/** Don't send a turn while an image is still uploading (max ~15 s). */
async function uploadsSettled() {
  for (let i = 0; attachments.busy && i < 60; i++) await new Promise((r) => setTimeout(r, 250));
}

/** Start a hub stream for the active session. args follow the session id (e.g. payload, options). */
function runTurn(method, ...args) {
  if (!active || hub?.state !== 'Connected') {
    setState('idle');
    sysMsg(!active ? "Suhbat hali ochilmadi — bir soniyadan keyin qayta urinib ko'ring." : "Server bilan aloqa yo'q — qayta ulanyapman…", 'error');
    return;
  }
  const turnSession = active.id;       // pin: messages go to the session selected when Space was released
  assistantBubble = null;
  setTurnBusy(true);
  activeStream = hub.stream(method, turnSession, ...args).subscribe({
    next: (ev) => { if (active?.id === turnSession) onEvent(ev); },
    error: (err) => {
      activeStream = null; setTurnBusy(false); resetInspect();
      console.warn('turn failed', err);
      sysMsg("Javob olib bo'lmadi — aloqani tekshirib, qayta urinib ko'ring.", 'error'); setState('idle');
    },
    complete: () => { activeStream = null; setTurnBusy(false); if (!player.busy) { setState('idle'); maybeStartQuiz(); } },
  });
}

/** While a turn runs, "Darsni yakunlash" and the lesson buttons wait (no double lesson ends, no lost answers). */
function setTurnBusy(on) {
  $('end-lesson').disabled = on;
  document.querySelectorAll('#lesson-chips button').forEach((b) => { b.disabled = on; });
}
function resetInspect() {
  avatar?.inspect(false);
  $('avatar-wrap').dataset.inspecting = 'false';
}
/** The automatic reconnect gave up (server restarted, network down): keep trying, calmly. */
let reconnecting = false;
async function reconnectHub() {
  if (reconnecting) return;
  reconnecting = true;
  for (let wait = 2000; hub.state !== 'Connected'; wait = Math.min(wait * 2, 30000)) {
    await new Promise((r) => setTimeout(r, wait));
    try { if (hub.state === 'Disconnected') await hub.start(); } catch { /* try again */ }
  }
  reconnecting = false;
  sysMsg('Aloqa tiklandi ✅');
}

function onEvent(ev) {
  switch (ev.type) {
    case 'state': setState(ev.state); break;
    case 'transcript': lastUserBubble = bubble('user', ev.text, { createdAt: new Date().toISOString() }); break;
    case 'cutoff':                                           // server judged the transcript a fragment
      avatar.setState('speaking'); avatar.setEmotion('annoyed_cutoff'); avatar.cue('exasperated_roll');
      if (lastUserBubble) lastUserBubble.classList.add('fragment');
      break;
    case 'attachments':                                       // server confirmed images for this turn (voice turn → add thumbs)
      if (lastUserBubble && !lastUserBubble.querySelector('.thumbs')) addThumbs(lastUserBubble, ev.images);
      break;
    case 'image_pending': board.showImagesPending(ev.text, ev.index); break;
    case 'images':
      board.showImages(ev.text, ev.images);
      addThumbs(assistantBubble ?? bubble('assistant', ''), ev.images);
      break;
    case 'image_filters':                                     // offline: render variations in the browser
      renderVariations(ev.sourceUrl, ev.presets).then((items) => {
        board.showImages(ev.text, items);
        addThumbs(assistantBubble ?? bubble('assistant', ''), items);
      }).catch(() => sysMsg('Variantlarni chizib bo\'lmadi.'));
      break;
    case 'policy':
      if (ev.policy.showSupportCard) $('support-card').hidden = false;
      break;
    case 'mentor':                                    // v2 header: emotion, rageLevel, shyLevel, userMood, replyLanguage, cues, pivotToTopic
      replyLang = ev.mentor.replyLanguage || null;
      pendingBarrier = null;
      if (ev.mentor.bodyAction?.action) {
        const done = body.perform(ev.mentor.bodyAction.action);
        if (ev.mentor.bodyAction.beforeSegment >= 0) pendingBarrier = { segment: ev.mentor.bodyAction.beforeSegment, promise: done };
      }
      $('avatar-wrap').dataset.inspecting = 'false';
      mentor.onHeader(ev.mentor);
      break;
    case 'speech': {
      const item = { text: ev.text, speech: ev.speech, segment: ev.segment };
      if (pendingBarrier && ev.segment?.index === pendingBarrier.segment && ev.segment.firstOfSegment) {
        player.enqueueBarrier(pendingBarrier.promise);   // e.g. sip the tea first, then speak
        pendingBarrier = null;
      }
      if (!assistantBubble) assistantBubble = bubble('assistant', '', { emotion: ev.segment?.emotion, createdAt: new Date().toISOString() });
      const body = assistantBubble.firstChild;
      if (body.childNodes.length) body.append(' ');
      if (ev.segment && ev.segment.type !== 'speech') {
        const v = document.createElement('span'); v.className = 'vocal'; v.textContent = MentorController.displayText(item);
        body.append(v);
      } else body.append(ev.text);
      scrollChat();
      player.enqueue(item, ev.segment?.lang || replyLang || active.language || language);
      break;
    }
    case 'board': board.show(ev.board); break;
    case 'quiz': quiz.arm(ev.quiz); break;                   // countdown starts when playback goes idle
    case 'quiz_result': quiz.result({ correct: ev.quizResult.correct, feedback: ev.quizResult.feedback }); break;
    case 'mistakes':
      for (const m of ev.mistakes) {
        const div = document.createElement('div');
        div.className = 'msg mistake';
        div.innerHTML = '<span>✗ </span>';
        const wrong = document.createElement('s'); wrong.textContent = m.userSaid;
        const right = document.createElement('strong'); right.textContent = m.correctForm;
        div.append(wrong, ' → ', right);
        $('messages').append(div);
      }
      scrollChat();
      break;
    case 'homework':
      sysMsg("📝 Uy ishi tayyorlanmoqda — bir necha soniyada chap paneldagi «Uy ishi» bo'limida paydo bo'ladi.");
      homework.refreshCount();
      break;
    case 'done':
      active.messageCount += 2;
      renderHeader();
      if (ev.rageLevel != null) mentor.setRage(ev.rageLevel);
      if (ev.latencyMs) console.info(`[Ustoz] first audio after ${ev.latencyMs} ms (server)`);
      sidebar.refresh().then(() => sidebar.setActive(active.id)).catch(() => {});
      loadMentor();
      showGenderChips(ev.onboarding);
      break;
    case 'error': sysMsg(ev.text, 'error'); resetInspect(); setState('idle'); break;
  }
}

// ---------------- Mentor profile (real level, homework, anger) ----------------
async function loadMentor() {
  const p = await auth.api('/api/mentor').catch(() => null);
  if (!p) return;
  mentor.setRage(p.angerLevel);
  const en = p.progress.find((x) => x.subject === (activeSubject ?? 'english'));
  const subjName = { english: 'English', russian: 'Русский' }[activeSubject] ?? '';
  $('level-chip').textContent = `${subjName ? subjName + ' · ' : ''}Daraja: ${en?.level === 'A0' ? '0 dan' : en?.level ?? '—'}`;
  $('subject-select').value = activeSubject ?? '';
  $('level-select').value = en?.level ?? 'A0';
  player.levelRate = LEVEL_RATE[en?.level] ?? 1;
  $('style-select').value = p.style;
  applyStyle(p.style, false);
  renderWhiteboard();
}

/** The little whiteboard on Teacher's wall follows the language being learned (and shows today's topic). */
const WHITEBOARD = {
  english: ['Hello!', 'How are you?', 'I am · Men', 'you are · Sen'],
  russian: ['Привет!', 'Как дела?', 'Я · Men', 'ты · Sen'],
  none: ['Hello!', 'Привет!', 'I am · Я · Men', 'you are · ты'],
};
/** "2026-12-7" → "7-dekabr" / "Dec 7" / "7 декабря" (the language on the board). */
function boardDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!d || !m) return '';
  if (activeSubject === 'english') return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (activeSubject === 'russian') return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { month: 'long', day: 'numeric' });
  const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  return `${d}-${months[m - 1]}`;
}
async function renderWhiteboard() {
  const chalk = document.getElementById('chalk-date');
  if (chalk) chalk.textContent = boardDate(chalk.dataset.date);
  const lines = WHITEBOARD[activeSubject] ?? WHITEBOARD.none;
  lines.forEach((t, i) => { const el = document.getElementById(`wb-${i + 1}`); if (el) el.textContent = t; });
  const topicEl = document.getElementById('wb-topic');
  if (!topicEl) return;
  topicEl.textContent = '';
  if (!activeSubject) return;
  const plan = await auth.api('/api/lesson/plan').catch(() => null);
  if (plan?.subject !== activeSubject) return;                // a newer switch already won
  const topic = plan?.topics?.[(plan.current ?? 1) - 1] ?? '';
  const short = topic.split(/[(:—–]/)[0].trim();          // "Present Simple (I work / he works)" → "Present Simple"
  topicEl.textContent = short.length > 22 ? short.slice(0, 21) + '…' : short;
}
$('hw-toggle').onclick = () => { sidebar.closeMobile?.(); homework.open(); };
$('homework-open').onclick = () => { sidebar.closeMobile(); homework.open(); };
/** Save the language + level; Teacher announces the change. */
async function chooseSubject(subject, level, speak = true) {
  const r = await auth.api('/api/mentor/subject', { method: 'PUT', body: JSON.stringify({ subject, level }) }).catch(() => null);
  if (!r) { sysMsg("Saqlab bo'lmadi — qayta urinib ko'ring.", 'error'); return; }
  activeSubject = r.subject;
  player.levelRate = LEVEL_RATE[r.level] ?? 1;
  loadMentor();
  if (!speak) return;
  const name = r.subject === 'russian' ? 'rus tili' : 'ingliz tili';
  const text = `Ajoyib! ${name}, ${r.level === 'A0' ? "noldan" : r.level + ' daraja'}. Bugungi ${r.lesson}-dars mavzusi: ${r.topic}. Qani, boshladik — salom deng!`;
  interrupt(); player.unlock(); avatar.setState('speaking'); avatar.setEmotion('teaching');
  player.enqueue({ text, speech: {}, segment: { index: 0, type: 'speech', emotion: 'teaching', intensity: 1, firstOfSegment: true } }, 'uz-UZ');
  sysMsg(`📚 ${name} · ${r.level === 'A0' ? '0 dan' : r.level} · ${r.lesson}/${r.total}-dars: ${r.topic}`);
}
$('level-select').onchange = (e) => {
  if (!activeSubject) { openSubjectPicker(); return; }
  chooseSubject(activeSubject, e.target.value);
};
$('subject-select').onchange = (e) => chooseSubject(e.target.value, null);

// First lesson: a friendly picker instead of a form.
function openSubjectPicker() {
  const dlg = $('subject-picker');
  if (dlg.open) return;
  const pick = { subject: activeSubject, level: null };
  const sync = () => {
    dlg.querySelectorAll('.sp-row button').forEach((b) => b.classList.toggle('on', pick[b.closest('.sp-row').dataset.k] === b.dataset.v));
    dlg.querySelector('.sp-go').disabled = !(pick.subject && pick.level);
    dlg.querySelector('.sp-test').disabled = !pick.subject;
  };
  dlg.querySelector('.sp-test').onclick = async () => {
    dlg.close();
    const level = await placementTest(pick.subject);
    if (level) await chooseSubject(pick.subject, level);
    else openSubjectPicker();
  };
  dlg.querySelectorAll('.sp-row button').forEach((b) => { b.onclick = () => { pick[b.closest('.sp-row').dataset.k] = b.dataset.v; sync(); }; });
  dlg.querySelector('.sp-go').onclick = async () => { dlg.close(); document.body.classList.remove('modal-open'); await chooseSubject(pick.subject, pick.level); };
  dlg.onclose = () => document.body.classList.remove('modal-open');
  sync();
  document.body.classList.add('modal-open');
  dlg.showModal();
}

// Course map: every topic of the level; pick one to study it now.
$('course-plan').onclick = async () => {
  sidebar.closeMobile?.();
  if (!activeSubject) { openSubjectPicker(); return; }
  try {
    await openCoursePlan(auth.api, (r) => {
      sysMsg(`📚 ${r.lesson}/${r.total}-dars: ${r.topic}`);
      sendChip(`Teacher, ${r.lesson}-darsni boshlaymiz: ${r.topic}.`);
    });
  } catch { sysMsg("Dasturni yuklab bo'lmadi — internetni tekshiring.", 'error'); }
};
// Quick lesson moves under the stage.
function sendChip(text) {
  const inp = $('text-input');
  inp.value = text;
  $('text-form').requestSubmit();
}
for (const [icon, label, text] of LESSON_CHIPS) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = `${icon} ${label}`; b.title = text;
  b.onclick = () => { if (!activeSubject) { openSubjectPicker(); return; } sendChip(text); };
  $('lesson-chips').append(b);
}

// "Darsni yakunlash": Teacher sums up and the homework is prepared.
$('end-lesson').onclick = () => {
  if (!activeSubject) { openSubjectPicker(); return; }
  interrupt(); player.unlock();
  turnStartedAt = performance.now();
  bubble('user', '🏁 Darsni yakunlash', { createdAt: new Date().toISOString() });
  setState('thinking');
  runTurn('EndLesson');
};
// ---------------- Style & level: Teacher really changes (face, room, voice, words) ----------------
const STYLE_LINE = {
  soft: ["Mayli, endi yumshoq va sabrli bo'laman. Shoshilmasdan, birga o'rganamiz.", 'teaching'],
  strict: ["Yaxshi. Endi qattiqqo'l ustozman — dangasalikka yo'l yo'q!", 'scolding'],
  savage: ["Olovli rejim yoqildi! Endi hech bir xatoni kechirmayman — tayyor tur!", 'angry_flame'],
};
function applyStyle(style, speak = true) {
  $('call-card').dataset.style = style;
  avatar.style = style;
  if (!speak) return;
  const [text, emotion] = STYLE_LINE[style] ?? STYLE_LINE.strict;
  interrupt(); player.unlock();
  avatar.setState('speaking'); avatar.setEmotion(emotion); $('avatar-wrap').dataset.emotion = emotion;
  player.enqueue({ text, speech: {}, segment: { index: 0, type: 'speech', emotion, intensity: 1, firstOfSegment: true } }, 'uz-UZ');
}
$('style-select').onchange = async (e) => {
  let style = e.target.value;
  const age = auth.getUser()?.age;
  if (style === 'savage' && age != null && age < 16) {
    sysMsg("16 yoshgacha bo'lgan o'quvchilar uchun «Olovli» uslub o'chirilgan — «Qattiqqo'l» qoldi.");
    style = 'strict'; e.target.value = style;
  }
  applyStyle(style);
  await auth.api('/api/mentor/style', { method: 'PUT', body: JSON.stringify({ style }) }).catch(() => {});
};
/** Browser-voice speed by level: A1 slow and clear … C2 natural fast. */
const LEVEL_RATE = { A0: 0.75, A1: 0.82, A2: 0.9, B1: 1, B2: 1.05, C1: 1.1, C2: 1.15 };

// ---------------- Pop-quiz ----------------
function maybeStartQuiz() {
  if (!quiz.pending || quiz.running || activeStream || player.busy) return;
  const q = quiz.pending;
  hub.invoke('QuizStarted', q.id).catch(() => {});          // server starts its own clock too
  quiz.start(() => {                                         // time's up → Ustoz reacts
    if (avatar.state === 'listening') return;                // student is mid-answer; let them finish
    player.stop(); mentor.interrupt();                       // not interrupt(): that would reset the quiz → no verdict
    setState('thinking');
    runTurn('QuizTimeout', q.id);
  });
}

// ---------------- Weekly report ----------------
$('weekly-report').onclick = async () => {
  sidebar.closeMobile();
  interrupt();
  const r = await auth.api('/api/analytics/weekly-report').catch(() => null);
  if (!r) { sysMsg('Hisobotni yuklab bo\'lmadi.'); return; }
  board.showReport(r);                                       // numbers on the board…
  setState('thinking');
  runTurn('WeeklyRoast');                                    // …and Ustoz roasts them out loud
};

// ---------------- Board / mic language ----------------
$('board-toggle').onclick = () => {
  if (board.visible) { board.hide(); return; }
  if (!$('board').querySelector('.board-body').childElementCount)
    board.show({ type: 'empty', title: "Hozircha yozuv yo'q",
      markdownBody: "Teacher dars davomida yangi so'zlar, qoidalar va misollarni shu yerga yozadi. " +
        "Masalan, «Doskaga yozib tushuntiring» deb so'rang." }, { animate: false });
  $('board').hidden = false;
  $('board').closest('.stage').classList.add('with-board');
};
function renderMicLang() {
  for (const btn of $('lang-seg').querySelectorAll('button'))
    btn.setAttribute('aria-checked', String(btn.dataset.lang === micLang));
}
$('lang-seg').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-lang]');
  if (!btn) return;
  micLang = btn.dataset.lang;                     // auto | uz-UZ | ru-RU | en-US — Ustoz answers in the language you speak
  try { localStorage.setItem('ustoz.lang', micLang); } catch { /* private mode */ }
  renderMicLang();
});

// ---------------- Welcome / onboarding (empty conversation) ----------------
const SUGGESTIONS = [
  'Bugungi darsni boshlaymiz!',
  "'Mening ismim …' inglizcha qanday aytiladi?",
  'Present Simple ni oddiy misollar bilan tushuntiring',
  "Ruscha salomlashishni o'rgating",
  "Menga 5 ta yangi so'z o'rgating",
];
function renderWelcome() {
  if ($('messages').querySelector('.msg')) return;
  const w = document.createElement('div');
  w.className = 'welcome';
  const meeting = onboardingStep < 4;
  const hold = TOUCH ? 'Mikrofonni bosib turib' : '<kbd>Space</kbd> ni bosib turib';
  w.innerHTML = meeting
    ? `<h4>Salom! 👋 Men — Teacher.</h4><p>Keling, avval tanishib olaylik — sizdan bir-ikki narsani so'rayman. ${hold} <b>"Salom"</b> deng yoki pastdagi tugmani bosing.</p>`
    : `<h4>Salom! 👋 Men — Teacher, ingliz va rus tili ustozingiz.</h4><p>${hold} gapiring, pastda yozing yoki dars tugmalaridan foydalaning. Misol uchun:</p>`;
  const row = document.createElement('div');
  row.className = 'suggest';
  for (const text of meeting ? ['Salom, Teacher!'] : SUGGESTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = () => { $('text-input').value = text; $('text-form').requestSubmit(); };
    row.append(b);
  }
  w.append(row);
  $('messages').append(w);
}

$('new-session').onclick = () => { sidebar.closeMobile(); openNewChat().catch(() => sysMsg("Yangi chat ochilmadi — internetni tekshiring.", 'error')); };
let micTest = null;
$('mic-test').onclick = () => { sidebar.closeMobile(); interrupt(); (micTest ??= new MicTest({ getLang: () => sttLang() })).open(); };
$('new-notebook').onclick = async () => {
  sidebar.closeMobile();
  homework.close();                                  // one side panel at a time — the notebook must be visible
  try {
    const n = await notebook.create();
    await sidebar.refreshNotebooks();
    sidebar.setActiveNotebook(n.id);
  } catch { sysMsg("Bloknot yaratilmadi — qayta urinib ko'ring.", 'error'); }
};
$('logout').onclick = async () => {
  interrupt();
  try { await hub?.stop(); await auth.logout(); } catch { /* leave anyway */ } finally { location.reload(); }
};
$('lang-select').onchange = async (e) => {
  language = e.target.value;
  const voices = { 'uz-UZ': 'uz-UZ-SardorNeural', 'ru-RU': 'ru-RU-DmitryNeural', 'en-US': 'en-US-AndrewNeural' };
  const ok = await auth.api('/api/preferences', { method: 'PUT',
    body: JSON.stringify({ language, voice: voices[language], avatarId: 'ustoz-classic', speechRate: 1 }) }).then(() => true, () => false);
  if (!ok) { sysMsg("Tilni saqlab bo'lmadi.", 'error'); return; }
  if (active && !active.messageCount) active.language = language;   // only empty threads switch language
};

function bubble(role, text, meta = {}) {
  $('messages').querySelector('.welcome')?.remove();
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  const body = document.createElement('span');
  body.textContent = text;
  div.append(body);
  if (role !== 'system' && meta.createdAt) {
    const m = document.createElement('span');
    m.className = 'meta';
    const time = new Date(meta.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    m.textContent = [time, EMOTION_LABEL[meta.emotion], meta.angerLevel ? `jahl ${meta.angerLevel}/10` : '']
      .filter(Boolean).join(' · ');
    div.append(m);
  }
  if (meta.attachments?.length) addThumbs(div, meta.attachments);
  $('messages').append(div);
  scrollChat();
  return div;
}

function addThumbs(bubbleEl, images) {
  let wrap = bubbleEl.querySelector('.thumbs');
  if (!wrap) { wrap = document.createElement('div'); wrap.className = 'thumbs'; bubbleEl.append(wrap); }
  for (const im of images) {
    const img = document.createElement('img');
    img.src = im.url; img.alt = im.label || 'rasm'; img.loading = 'lazy';
    img.onclick = () => lightbox(im.url, img.alt);
    wrap.append(img);
  }
  scrollChat();
}
function loadingRow() { const d = document.createElement('div'); d.className = 'day-sep'; d.textContent = 'Yuklanmoqda…'; return d; }
/** System notice in the chat. kind 'info' (grey, ℹ) or 'error' (red). */
const sysMsg = (t, kind = 'info') => { const b = bubble('system', t); b?.classList?.add(kind); return b; };
const scrollChat = () => { const m = $('messages'); m.scrollTop = m.scrollHeight; };

boot();

// Esc in the text field → leave it, so Space works as push-to-talk again.
$('text-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') e.target.blur(); });

// Clicking the logo opens it big; "Yopish", a click outside it or Esc closes it.
{
  const dlg = document.getElementById('logo-view');
  for (const img of document.querySelectorAll('.brand .logo')) {
    img.setAttribute('role', 'button'); img.tabIndex = 0; img.title = 'Logotipni ochish';
    const open = (e) => { e.stopPropagation(); if (!dlg.open) dlg.showModal(); };
    img.addEventListener('click', open);
    img.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
  }
  dlg.querySelector('.logo-close').onclick = () => dlg.close();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });   // the backdrop
}
