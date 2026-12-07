// Language school helpers: a 12-question placement test, the course map (all topics of the level) and quick lesson chips.

const BANK = {
  english: [
    ['A1', 'She ___ a teacher.', ['is', 'are', 'am'], 0],
    ['A1', 'I ___ breakfast at 8 every day.', ['has', 'have', 'having'], 1],
    ['A2', 'Yesterday we ___ to the park.', ['go', 'gone', 'went'], 2],
    ['A2', 'This book is ___ than that one.', ['more interesting', 'interesting', 'most interesting'], 0],
    ['B1', 'If it rains tomorrow, we ___ at home.', ['stayed', 'will stay', 'stay'], 1],
    ['B1', 'I have lived here ___ 2019.', ['for', 'from', 'since'], 2],
    ['B2', 'If I ___ about the problem, I would have helped.', ['had known', 'knew', 'have known'], 0],
    ['B2', 'The work ___ by the time the meeting started.', ['has finished', 'had been finished', 'was finishing'], 1],
    ['C1', 'Hardly ___ the station when the train left.', ['I had reached', 'I reached', 'had I reached'], 2],
    ['C1', 'She is used to ___ up early.', ['getting', 'get', 'got'], 0],
    ['C2', 'His argument was so ___ that nobody could find a flaw in it.', ['cogently', 'cogent', 'cogency'], 1],
    ['C2', 'The answer was deliberately ___, avoiding any clear commitment.', ['eloquent', 'equivalent', 'equivocal'], 2],
  ],
  russian: [
    ['A1', 'Как ___ зовут?', ['тебя', 'ты', 'тебе'], 0],
    ['A1', 'Это ___ книга.', ['мой', 'моя', 'моё'], 1],
    ['A2', 'Вчера я ___ в кино.', ['хожу', 'пойду', 'ходил'], 2],
    ['A2', 'Я живу в ___.', ['Москве', 'Москва', 'Москву'], 0],
    ['B1', 'Мы долго говорили ___ новом фильме.', ['в', 'о', 'на'], 1],
    ['B1', 'Если завтра ___ время, я тебе позвоню.', ['было', 'есть', 'будет'], 2],
    ['B2', 'Он ___ эту книгу за два дня.', ['прочитал', 'читал', 'читает'], 0],
    ['B2', 'Я не знаю, придёт ___ он сегодня.', ['бы', 'ли', 'же'], 1],
    ['C1', '___ на трудности, проект завершили в срок.', ['Благодаря', 'Вследствие', 'Несмотря'], 2],
    ['C1', 'Если бы ты меня предупредил, я бы ___ раньше.', ['пришёл', 'приду', 'прихожу'], 0],
    ['C2', 'Его доводы показались мне весьма ___.', ['убедительно', 'убедительными', 'убеждением'], 1],
    ['C2', 'Решение приняли ___ мнению большинства.', ['благодаря', 'ввиду', 'вопреки'], 2],
  ],
};
const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Score → level: each level has two questions; a level counts once at least one of its pair is right and the levels below hold. */
export function levelFromAnswers(subject, answers) {
  const bank = BANK[subject];
  let level = 'A0';
  for (let i = 1; i < LEVELS.length; i++) {
    const qs = bank.map((q, k) => [q, k]).filter(([q]) => q[0] === LEVELS[i]);
    const right = qs.filter(([q, k]) => answers[k] === q[3]).length;
    if (right === 0) break;
    level = LEVELS[i];
    if (right === 1 && i >= 3) break;                    // one of two at B1+ → that level, not higher
  }
  return level;
}

/** Placement test dialog. Resolves with a level (A0..C2) or null if closed. */
export function placementTest(subject) {
  const bank = BANK[subject] ?? BANK.english;
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'subject-picker placement';
    const answers = [];
    let i = 0;
    const draw = () => {
      if (i >= bank.length) {
        const level = levelFromAnswers(subject, answers);
        const right = answers.filter((a, k) => a === bank[k][3]).length;
        dlg.innerHTML = `<h3>Natija: ${right}/${bank.length}</h3>
          <p class="pl-level">Sizning darajangiz: <b>${level === 'A0' ? "0 dan" : level}</b></p>
          <p class="pl-note">Teacher darsni shu darajadan boshlaydi. Keyin xohlasangiz darajani o'zgartirishingiz mumkin.</p>
          <button type="button" class="sp-go">Shu darajadan boshlash →</button>`;
        dlg.querySelector('.sp-go').onclick = () => { dlg.close(); resolve(level); };
        return;
      }
      const [, q, opts] = bank[i];
      dlg.innerHTML = `<h3>Darajani aniqlash · ${i + 1}/${bank.length}</h3>
        <div class="pl-bar"><i style="width:${(i / bank.length) * 100}%"></i></div>
        <p class="pl-q" lang="${subject === 'russian' ? 'ru' : 'en'}"></p>
        <div class="pl-opts"></div>
        <button type="button" class="pl-skip">Bilmayman</button>`;
      dlg.querySelector('.pl-q').textContent = q;
      const box = dlg.querySelector('.pl-opts');
      opts.forEach((o, k) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = o;
        b.onclick = () => { answers[i] = k; i++; draw(); };
        box.append(b);
      });
      dlg.querySelector('.pl-skip').onclick = () => { answers[i] = -1; i++; draw(); };
    };
    dlg.addEventListener('close', () => { document.body.classList.remove('modal-open'); dlg.remove(); resolve(null); });
    document.body.append(dlg);
    draw();
    document.body.classList.add('modal-open');
    dlg.showModal();
  });
}

/** The course map: topics of the level; done ✓, today ▶; click one to study it. */
export async function openCoursePlan(api, onGoto) {
  const plan = await api('/api/lesson/plan').catch(() => null);
  if (!plan) throw new Error('plan');
  if (!plan.subject) return false;
  const dlg = document.createElement('dialog');
  dlg.className = 'subject-picker course-plan';
  const name = plan.subject === 'russian' ? 'Rus tili' : 'Ingliz tili';
  dlg.innerHTML = `<h3></h3>
    <p class="pl-note"></p>
    <ol class="cp-list"></ol><button type="button" class="pl-skip">Yopish</button>`;
  dlg.querySelector('.pl-note').textContent = (plan.review ? '🔁 Takrorlash bosqichi · ' : '')
    + `${plan.current}/${plan.topics.length}-dars. Mavzuni bosib, o'sha darsga o'tishingiz mumkin.`;
  dlg.querySelector('h3').textContent = `📚 ${name} · ${plan.levelName}`;
  const list = dlg.querySelector('.cp-list');
  plan.topics.forEach((t, k) => {
    const li = document.createElement('li');
    const n = k + 1;
    li.className = n < plan.current ? 'done' : n === plan.current ? 'now' : '';
    const b = document.createElement('button'); b.type = 'button';
    b.innerHTML = `<span class="cp-mark">${n < plan.current ? '✓' : n === plan.current ? '▶' : n}</span><span class="cp-t"></span>`;
    b.querySelector('.cp-t').textContent = t;
    b.onclick = async () => {
      dlg.close();
      if (n === plan.current) return;
      const r = await api('/api/lesson/goto', { method: 'PUT', body: JSON.stringify({ lesson: n }) }).catch(() => null);
      if (r) onGoto(r);
    };
    li.append(b); list.append(li);
  });
  dlg.querySelector('.pl-skip').onclick = () => dlg.close();
  dlg.addEventListener('close', () => { document.body.classList.remove('modal-open'); dlg.remove(); });
  document.body.append(dlg);
  document.body.classList.add('modal-open');
  dlg.showModal();
  return true;
}

/** One-tap lesson moves — typed for the student so the teacher gets a clear request. */
export const LESSON_CHIPS = [
  ['🔁', 'Qayta tushuntir', "Teacher, buni boshqacha, soddaroq qilib qayta tushuntirib bering."],
  ['💡', 'Misol', 'Teacher, shu mavzuga yana 3 ta oddiy misol bering, tarjimasi bilan.'],
  ['🗣', 'Talaffuz', "Teacher, bugungi yangi so'zlarni sekin talaffuz qilib bering, men takrorlayman."],
  ['🏋', 'Mashq', "Teacher, menga shu mavzu bo'yicha bitta mashq bering, men javob beraman."],
  ['✅', 'Test', "Teacher, shu mavzu bo'yicha og'zaki test qiling — bittadan savol bering."],
  ['➡', 'Keyingi qadam', "Tushundim, Teacher. Keyingi qadamga o'tamiz."],
];
