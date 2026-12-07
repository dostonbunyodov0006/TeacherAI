// "Uy ishi": the homework of each finished lesson — a reading text with questions, multiple-choice tests and a written
// task. The list is grouped Bugun / Kecha / Oldingi; tests are graded on submit, the writing by the AI with feedback.
import * as auth from './api.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const SUBJECT = { english: 'English', russian: 'Русский' };
const dayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

export class HomeworkPanel {
  #panel; #body; #title; #poll = 0; #openId = null; #openState = null;
  onCount = (_pending) => {};       // sidebar badge
  onClosed = () => {};

  constructor(panel) {
    this.#panel = panel;
    this.#body = panel.querySelector('.hw-body');
    this.#title = panel.querySelector('.hw-head h3');
    panel.querySelector('.hw-close').onclick = () => this.close();
    panel.querySelector('.hw-back').onclick = () => this.showList();
  }

  get isOpen() { return !this.#panel.hidden; }

  async open() {
    this.#panel.hidden = false;
    this.#panel.closest('.stage')?.classList.add('with-homework');
    await this.showList();
  }

  close() {
    // the badge poll keeps running: homework still being prepared must light up the badge when it's ready
    this.#panel.hidden = true;
    this.#panel.closest('.stage')?.classList.remove('with-homework');
    this.#openId = null;
    this.onClosed();
  }

  /** Refresh the badge (pending = ready but not yet done); keeps polling while something is being prepared. */
  async refreshCount() {
    const list = await auth.api('/api/homework').catch(() => []);
    this.onCount(list.filter((h) => h.state === 'ready').length);
    if (list.some((h) => h.state === 'preparing')) { clearTimeout(this.#poll); this.#poll = setTimeout(() => this.#tick(), 3000); }
    return list;
  }

  async #tick() {
    const list = await this.refreshCount();
    if (this.isOpen && !this.#openId) this.#renderList(list);
    // re-render the open homework ONLY when it has just become ready — never while the student is filling it in
    const st = this.#openId ? list.find((h) => h.id === this.#openId)?.state : null;
    if (this.isOpen && this.#openId && this.#openState === 'preparing' && st && st !== 'preparing') this.openItem(this.#openId);
  }

  async showList() {
    this.#openId = null;
    this.#panel.classList.remove('detail');
    this.#title.textContent = '📝 Uy ishi';
    this.#body.replaceChildren(el('p', 'hw-muted', 'Yuklanmoqda…'));
    this.#renderList(await this.refreshCount());
  }

  #renderList(list) {
    if (!list.length) {
      this.#body.replaceChildren(el('p', 'hw-muted',
        "Hali uy ishi yo'q. Darsni o'tib, oxirida «🏁 Darsni yakunlash» tugmasini bosing — Teacher uy ishini shu yerga qo'yadi."));
      return;
    }
    const today = dayKey(new Date()), yest = dayKey(new Date(Date.now() - 86_400_000));
    const groups = [['Bugun', []], ['Kecha', []], ['Oldingi', []]];
    for (const h of list) (dayKey(h.createdAt) === today ? groups[0] : dayKey(h.createdAt) === yest ? groups[1] : groups[2])[1].push(h);
    const frag = document.createDocumentFragment();
    for (const [name, items] of groups) {
      if (!items.length) continue;
      frag.append(el('div', 'hw-group', name));
      for (const h of items) {
        const b = el('button', `hw-item ${h.state}`);
        b.type = 'button';
        const t = el('div', 'hw-item-title', h.title);
        const status = { preparing: '⏳ tayyorlanmoqda…', ready: '✍️ bajarilmagan', failed: '⚠️ tayyorlab bo\'lmadi', done: `✅ ${h.score}/100` }[h.state];
        const m = el('div', 'hw-item-meta', `${SUBJECT[h.subject] ?? h.subject} · ${h.level ?? ''} · ${status}`);
        b.append(t, m);
        b.onclick = () => this.openItem(h.id);
        frag.append(b);
      }
    }
    this.#body.replaceChildren(frag);
  }

  async openItem(id) {
    this.#openId = id;
    this.#panel.classList.add('detail');
    const h = await auth.api(`/api/homework/${id}`).catch(() => null);
    if (!h || this.#openId !== id) return;
    this.#openState = h.state;
    this.#title.textContent = h.title;
    if (h.state === 'preparing') {
      this.#body.replaceChildren(el('p', 'hw-muted', '⏳ Teacher uy ishini tayyorlayapti… (odatda 10–30 soniya)'));
      this.refreshCount();
      return;
    }
    if (h.state === 'failed') {
      const p = el('div', 'hw-failed');
      p.append(el('p', null, "⚠️ Uy ishini tayyorlab bo'lmadi (AI band yoki limit tugagan)."));
      const retry = el('button', null, '🔄 Qayta tayyorlash');
      retry.onclick = async () => { await auth.api(`/api/homework/${id}/retry`, { method: 'POST' }).catch(() => {}); this.openItem(id); };
      p.append(retry);
      this.#body.replaceChildren(p);
      return;
    }
    this.#renderTask(h);
  }

  /** The task (or, when already done, the task with its results). */
  #renderTask(h) {
    const done = h.state === 'done';
    const c = h.content, sol = h.solution, res = h.result, ans = h.answers;
    const form = el('form', 'hw-form');
    if (done && res) {
      const s = el('div', `hw-score ${res.score >= 80 ? 'good' : res.score >= 50 ? 'mid' : 'low'}`);
      s.append(el('b', null, `${res.score}/100`), el('span', null, res.score >= 80 ? ' Barakalla!' : res.score >= 50 ? ' Yomon emas — xatolarni ko\'ring.' : ' Mavzuni takrorlash kerak.'));
      form.append(s);
    }
    const mcqBlock = (items, key, solItems, results, chosen) => {
      const wrap = el('ol', 'hw-mcq');
      items.forEach((q, i) => {
        const li = el('li');
        li.append(el('div', 'hw-q', q.q));
        q.options.forEach((opt, j) => {
          const lab = el('label', 'hw-opt');
          const r = document.createElement('input');
          r.type = 'radio'; r.name = `${key}-${i}`; r.value = String(j); r.disabled = done;
          if (done && chosen?.[i] === j) r.checked = true;
          lab.append(r, el('span', null, opt));
          if (done && results) {
            if (j === results[i]?.correct) lab.classList.add('right');
            else if (chosen?.[i] === j) lab.classList.add('wrong');
          }
          li.append(lab);
        });
        if (done && results?.[i]) {
          li.classList.add(results[i].ok ? 'ok' : 'bad');
          if (!results[i].ok && results[i].explain) li.append(el('div', 'hw-explain', `💡 ${results[i].explain}`));
        }
        wrap.append(li);
      });
      return wrap;
    };
    if (c.reading) {
      const sec = el('section', 'hw-sec');
      sec.append(el('h4', null, `📖 O'qish: ${c.reading.title}`), el('div', 'hw-text', c.reading.text));
      if (c.reading.questions.length) sec.append(mcqBlock(c.reading.questions, 'r', sol?.reading?.questions, res?.reading, ans?.reading));
      form.append(sec);
    }
    if (c.tests.length) {
      const sec = el('section', 'hw-sec');
      sec.append(el('h4', null, `✅ Testlar (${c.tests.length} ta)`), mcqBlock(c.tests, 't', sol?.tests, res?.tests, ans?.tests));
      form.append(sec);
    }
    c.writing.forEach((w, i) => {
      const sec = el('section', 'hw-sec');
      sec.append(el('h4', null, '✍️ Yozma topshiriq'), el('p', 'hw-task', w.task));
      if (w.hint) sec.append(el('p', 'hw-hint', `Maslahat: ${w.hint}`));
      const ta = el('textarea', 'hw-write');
      ta.name = `w-${i}`; ta.rows = 6; ta.placeholder = 'Javobingizni shu yerga yozing…'; ta.disabled = done;
      if (done) ta.value = ans?.writing?.[i] ?? '';
      sec.append(ta);
      const wr = res?.writing?.[i];
      if (done && wr) {
        const fb = el('div', 'hw-feedback');
        fb.append(el('b', null, `Baho: ${wr.score}/100. `), el('span', null, wr.feedback));
        if (wr.corrected) fb.append(el('div', 'hw-corrected', `To'g'ri varianti: ${wr.corrected}`));
        sec.append(fb);
      }
      form.append(sec);
    });
    if (!done) {
      const submit = el('button', 'hw-submit', '📤 Topshirish');
      submit.type = 'submit';
      const note = el('p', 'hw-muted hw-progress', '');
      form.append(note, submit);
      const pick = (key, n) => [...Array(n)].map((_, i) => { const r = form.querySelector(`input[name="${key}-${i}"]:checked`); return r ? Number(r.value) : null; });
      const body = () => ({
        reading: c.reading ? pick('r', c.reading.questions.length) : [],
        tests: pick('t', c.tests.length),
        writing: c.writing.map((_, i) => form.querySelector(`[name="w-${i}"]`).value),
      });
      // same rule as the server: at least 3 words and 10 letters — "-", "bilmayman" or one word isn't an answer
      const written = (t) => t.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length >= 3 && (t.match(/\p{L}/gu) || []).length >= 10;
      const check = (mark = false) => {
        const b = body();
        const total = b.reading.length + b.tests.length;
        const answered = b.reading.concat(b.tests).filter((x) => x != null).length;
        const wDone = b.writing.filter(written).length;
        for (const li of form.querySelectorAll('.hw-mcq > li'))
          li.classList.toggle('missing', mark && !li.querySelector('input:checked'));
        form.querySelectorAll('.hw-write').forEach((ta, i) => ta.classList.toggle('missing', mark && !written(b.writing[i])));
        const ok = answered === total && wDone === b.writing.length;
        note.textContent = ok ? "✅ Hammasi bajarildi — topshirishingiz mumkin."
          : `Bajarildi: ${answered}/${total} savol` + (b.writing.length ? ` · yozma ish ${wDone}/${b.writing.length}` : '') +
            ". Topshirish uchun hamma savolga javob bering" + (b.writing.length ? " va yozma topshiriqni to'liq yozing." : '.');
        submit.classList.toggle('not-ready', !ok);
        return ok;
      };
      form.addEventListener('change', () => check(form.dataset.tried === '1'));
      form.addEventListener('input', () => check(form.dataset.tried === '1'));
      check();
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!check(true)) {
          form.dataset.tried = '1';
          form.querySelector('.missing')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        submit.disabled = true; submit.textContent = '⏳ Tekshirilmoqda…';
        note.textContent = c.writing.length ? 'Yozma ishni AI tekshiryapti — bir necha soniya.' : '';
        try {
          await auth.api(`/api/homework/${h.id}/submit`, { method: 'POST', body: JSON.stringify(body()) });
          this.refreshCount();
          this.openItem(h.id);
          this.#panel.querySelector('.hw-body').scrollTop = 0;
        } catch (err) {
          if (err.status === 409) { this.refreshCount(); this.openItem(h.id); return; }   // already handed in (another tab)
          submit.disabled = false; submit.textContent = '📤 Topshirish';
          check(true);
          note.textContent = err.status === 400 && err.detail ? `⚠️ ${err.detail}`
            : "⚠️ Topshirib bo'lmadi — internet yoki server bilan muammo. Javoblaringiz saqlanib turibdi, qayta bosing.";
        }
      };
    }
    this.#body.replaceChildren(form);
  }
}
