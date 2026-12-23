(function () {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D'];
  const NO_FEEDBACK_DELAY_MS = 250;
  const EXAM_SIZE = 50;
  const EXAM_PASS = 33;
  const HISTORY_LIMIT = 20;

  const STORE = {
    settings: 'tsw2026.settings'
  };

  // Independent question banks. Each has its own questions, history and wrong-question pool;
  // ids overlap between banks, so they must never share storage keys.
  const BANKS = {
    tsw: {
      questions: window.QUESTIONS || [],
      history: 'tsw2026.history',
      wrongIds: 'tsw2026.wrongIds',
      sectionsLabel: 'Działy',
      sectionLabel: 'Dział',
      sectionAll: 'Wszystkie działy',
      searchHint: 'np. azymut, VIS, OPL',
      searchCorrectOnly: false,
      modePrefix: ''
    },
    vehicles: {
      questions: window.VEHICLES || [],
      history: 'tsw2026.vehicles.history',
      // v2: vehicle set replaced on 2026-12-11 (ids renumbered), old ids would point to other vehicles.
      wrongIds: 'tsw2026.vehicles.v2.wrongIds',
      sectionsLabel: 'Typy pojazdów',
      sectionLabel: 'Typ pojazdu',
      sectionAll: 'Wszystkie typy',
      searchHint: 'np. T-72, BTR, MiG',
      searchCorrectOnly: true,
      modePrefix: 'Pojazdy FR - '
    },
    patent: {
      questions: window.PATENT || [],
      history: 'tsw2026.patent.history',
      wrongIds: 'tsw2026.patent.wrongIds',
      sectionsLabel: 'Działy',
      sectionLabel: 'Dział',
      sectionAll: 'Wszystkie działy',
      searchHint: 'np. pozwolenie, magazynek, strzelnica',
      searchCorrectOnly: false,
      modePrefix: 'Patent Strzelecki - '
    }
  };
  Object.keys(BANKS).forEach((id) => {
    const b = BANKS[id];
    b.id = id;
    b.sections = [...new Set(b.questions.map((q) => q.section))];
    b.hasStatus = b.questions.some((q) => q.status);
  });

  const DELAY_OPTIONS = [1, 2, 3, 5, 7, 10];
  // delay = seconds the highlighted answer stays visible before the next question
  const DEFAULT_SETTINGS = { feedback: true, sound: true, delay: 5, shuffleAnswers: false, shuffleQuestions: true, showStatus: false };

  // --- storage helpers (localStorage may be unavailable, e.g. private mode) ---
  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  const settings = Object.assign({}, DEFAULT_SETTINGS, load(STORE.settings, {}));
  if (!DELAY_OPTIONS.includes(Number(settings.delay))) settings.delay = DEFAULT_SETTINGS.delay;

  // --- sound: generated with Web Audio, so no audio files are needed (works offline) ---
  let audioCtx = null;
  function beep(freqs, duration) {
    if (!settings.sound) return;
    try {
      // Created lazily on first answer click: browsers allow audio only after a user gesture.
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime;
      freqs.forEach((f, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const start = t0 + i * duration;
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    } catch (e) { /* audio is optional */ }
  }
  const soundOk = () => beep([660, 880], 0.12);   // rising two-tone
  const soundBad = () => beep([220, 165], 0.18);  // falling low two-tone

  // --- dom helpers ---
  const $ = (id) => document.getElementById(id);
  // Question text may contain *(...)* - our own clarifications added to the official PDF wording.
  // Rendered as <em> via DOM nodes (no innerHTML, so question text can never inject markup).
  const NOTE_RE = /\*(\([^*]+\))\*/g;
  function plainQuestion(text) {
    return text.replace(NOTE_RE, '$1');
  }
  function questionNodes(target, text, prefix) {
    if (prefix) target.appendChild(document.createTextNode(prefix));
    let last = 0;
    text.replace(NOTE_RE, (m, inner, idx) => {
      target.appendChild(document.createTextNode(text.slice(last, idx)));
      target.appendChild(el('em', null, inner));
      last = idx + m.length;
      return m;
    });
    target.appendChild(document.createTextNode(text.slice(last)));
    return target;
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function show(screen) {
    ['screen-start', 'screen-quiz', 'screen-result', 'screen-browse', 'screen-kb'].forEach((id) => { $(id).hidden = id !== screen; });
    const nested = screen !== 'screen-start';
    $('btn-back').hidden = !nested;
    $('topbar').classList.toggle('nested', nested);
    // While a test is in progress: no pull-to-refresh and no text selection (see html.quiz-active in style.css).
    document.documentElement.classList.toggle('quiz-active', screen === 'screen-quiz');
    window.scrollTo(0, 0);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function fmtTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function statusBadge(status) {
    // Vehicle questions have no status: return an empty text node so callers can append unconditionally.
    if (!status) return document.createTextNode('');
    return el('span', 'status status-' + status, '[' + status + ']');
  }
  // Image files keep the same names across versions while their content changes (1.10.0 renumbered
  // them), so the URL carries ?v= like the other assets. Without it a still-active service worker
  // of an older version serves its cached photo for the new question.
  function imageUrl(src) {
    return src + '?v=' + APP_VERSION;
  }
  // vehicles.js since 1.14.0 has "images" (all photos); "image" alone is the older format.
  function imagesOf(q) {
    return q.images || (q.image ? [q.image] : []);
  }
  // alt must not contain the vehicle name - it would reveal the answer.
  function imageNode(src, alt, lazy) {
    const img = el('img', 'q-image');
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.src = imageUrl(src);
    return img;
  }
  // One photo: a plain <img> as before. More photos: a slider built on native CSS scroll-snap.
  // The browser handles the swipe itself and does not fire "click" after a swipe, so a tap
  // still opens the lightbox (delegated listener on .q-image) and a swipe never does.
  function galleryNode(q, lazy) {
    const srcs = imagesOf(q);
    if (srcs.length === 1) return imageNode(srcs[0], 'Zdjęcie pojazdu', lazy);
    const box = el('div', 'gallery');
    const track = el('div', 'gallery-track');
    const dots = el('div', 'gallery-dots');
    srcs.forEach((src, i) => {
      const label = 'Zdjęcie ' + (i + 1) + ' z ' + srcs.length;
      track.appendChild(imageNode(src, 'Zdjęcie pojazdu, ' + label.toLowerCase(), lazy));
      const dot = el('button', 'gallery-dot');
      dot.type = 'button';
      dot.setAttribute('aria-label', label);
      dot.addEventListener('click', () => showSlide(box, i));
      dots.appendChild(dot);
    });
    let raf = 0;
    track.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => markDot(box, Math.round(track.scrollLeft / track.clientWidth)));
    }, { passive: true });
    box.append(track, dots);
    markDot(box, 0);
    return box;
  }
  function markDot(box, index) {
    box.querySelectorAll('.gallery-dot').forEach((d, i) => {
      if (i === index) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
  }
  function showSlide(box, index) {
    const track = box.querySelector('.gallery-track');
    const n = track.children.length;
    const i = (index + n) % n;
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
    markDot(box, i);
  }
  function setGallery(container, q) {
    container.replaceChildren();
    container.hidden = !imagesOf(q).length;
    if (!container.hidden) container.appendChild(galleryNode(q, false));
  }

  // --- lightbox: tap/click on any vehicle photo shows it enlarged (native <dialog>, Esc closes) ---
  function openLightbox(src) {
    const box = $('lightbox');
    $('lightbox-img').src = src;
    if (!box.open) box.showModal();
  }
  function closeLightbox() {
    const box = $('lightbox');
    if (box.open) box.close();
  }

  // --- quiz state ---
  let state = null;
  let timerId = null;
  let nextId = null;

  // Builds the per-attempt item list. Answer order is shuffled here (not in the data)
  // so the stored "correct" index always refers to the original order.
  function buildItems(questions) {
    return questions.map((q) => {
      // Number of answers depends on the bank: 4 (A-D), Patent Strzelecki has 3 (A-C).
      const base = q.answers.map((a, i) => i);
      const order = settings.shuffleAnswers ? shuffle(base) : base;
      return { q, order, chosen: null };
    });
  }

  function startQuiz(bank, mode, questions, meta) {
    if (!questions.length) {
      alertBox('Brak pytań spełniających wybrane kryteria.');
      return;
    }
    clearTimers();
    state = {
      bank,
      mode,
      meta: meta || {},
      source: questions.slice(),
      items: buildItems(questions),
      index: 0,
      ok: 0,
      bad: 0,
      started: Date.now(),
      locked: false
    };
    show('screen-quiz');
    timerId = setInterval(updateTimer, 1000);
    updateTimer();
    renderQuestion();
  }

  function clearTimers() {
    if (timerId) clearInterval(timerId);
    if (nextId) clearTimeout(nextId);
    timerId = null;
    nextId = null;
  }

  function elapsed() {
    return Math.round((Date.now() - state.started) / 1000);
  }
  function updateTimer() {
    if (state) $('q-timer').textContent = fmtTime(elapsed());
  }

  function renderQuestion() {
    const item = state.items[state.index];
    const total = state.items.length;
    $('q-progress').textContent = (state.index + 1) + ' / ' + total;
    $('q-bar').style.width = ((state.index) / total * 100) + '%';
    $('q-ok').textContent = state.ok;
    $('q-bad').textContent = state.bad;
    $('q-section').textContent = item.q.section;

    const qText = $('q-text');
    qText.textContent = '';
    questionNodes(qText, item.q.question);
    if (settings.showStatus) qText.appendChild(statusBadge(item.q.status));
    setGallery($('q-gallery'), item.q);
    closeLightbox(); // the enlarged photo of the previous question must not stay on top

    const box = $('q-answers');
    box.replaceChildren();
    item.order.forEach((origIdx, pos) => {
      const b = el('button', 'answer');
      b.type = 'button';
      b.dataset.orig = String(origIdx);
      b.appendChild(el('span', 'letter', LETTERS[pos] + ')'));
      b.appendChild(el('span', 'text', item.q.answers[origIdx]));
      b.addEventListener('click', () => choose(pos));
      box.appendChild(b);
    });
    const n = item.order.length;
    $('q-keys').textContent = 'Klawiatura: A-' + LETTERS[n - 1] + ' lub 1-' + n + '.';
    state.locked = false;
  }

  function choose(pos) {
    if (!state || state.locked) return;
    state.locked = true;
    const item = state.items[state.index];
    const origIdx = item.order[pos];
    item.chosen = origIdx;
    const correct = origIdx === item.q.correct;
    if (correct) state.ok++; else state.bad++;
    $('q-ok').textContent = state.ok;
    $('q-bad').textContent = state.bad;

    const buttons = $('q-answers').querySelectorAll('.answer');
    buttons.forEach((b) => { b.disabled = true; });

    if (correct) soundOk(); else soundBad();

    if (settings.feedback) {
      buttons.forEach((b) => {
        const o = Number(b.dataset.orig);
        if (o === item.q.correct) b.classList.add('is-correct');
        else if (o === origIdx) b.classList.add('is-wrong');
      });
    }
    nextId = setTimeout(nextQuestion, settings.feedback ? Number(settings.delay) * 1000 : NO_FEEDBACK_DELAY_MS);
  }

  function nextQuestion() {
    nextId = null;
    state.index++;
    if (state.index >= state.items.length) finish();
    else renderQuestion();
  }

  function finish() {
    clearTimers();
    const total = state.items.length;
    const pct = Math.round(state.ok / total * 100);
    const time = elapsed();
    const wrongItems = state.items.filter((it) => it.chosen !== it.q.correct);

    // Wrong-question pool used by "Tylko pytania z błędami": add new mistakes,
    // remove questions answered correctly this time.
    const bank = state.bank;
    const pool = new Set(load(bank.wrongIds, []));
    state.items.forEach((it) => {
      if (it.chosen === it.q.correct) pool.delete(it.q.id); else pool.add(it.q.id);
    });
    save(bank.wrongIds, [...pool]);

    const isExam = state.mode === 'exam50';
    const passed = isExam ? state.ok >= EXAM_PASS : null;

    const history = load(bank.history, []);
    history.unshift({
      date: new Date().toISOString(),
      mode: state.mode,
      ok: state.ok,
      total,
      pct,
      time,
      passed
    });
    save(bank.history, history.slice(0, HISTORY_LIMIT));

    const verdict = $('r-verdict');
    verdict.className = 'verdict';
    if (isExam) {
      verdict.textContent = passed ? 'ZALICZONY' : 'NIEZALICZONY (wymagane ' + EXAM_PASS + ' / ' + EXAM_SIZE + ')';
      verdict.classList.add(passed ? 'pass' : 'fail');
    } else {
      verdict.textContent = modeName(bank, state.mode);
    }
    $('r-ok').textContent = state.ok;
    $('r-total').textContent = total;
    $('r-pct').textContent = pct;
    $('r-ok2').textContent = state.ok;
    $('r-bad').textContent = state.bad;
    $('r-time').textContent = fmtTime(time);

    const list = $('r-wrong');
    list.replaceChildren();
    $('r-wrong-title').textContent = wrongItems.length ? 'Pytania z błędami (' + wrongItems.length + ')' : 'Bez błędów';
    $('r-retry-wrong').disabled = !wrongItems.length;
    wrongItems.forEach((it) => {
      const li = el('li');
      const head = el('p', null);
      head.appendChild(questionNodes(el('strong'), it.q.question));
      head.appendChild(statusBadge(it.q.status));
      li.appendChild(head);
      if (imagesOf(it.q).length) li.appendChild(galleryNode(it.q, true));
      const yourPos = it.order.indexOf(it.chosen);
      const rightPos = it.order.indexOf(it.q.correct);
      li.appendChild(el('p', 'yours', 'Twoja odpowiedź: ' + LETTERS[yourPos] + ') ' + it.q.answers[it.chosen]));
      li.appendChild(el('p', 'right', 'Poprawna: ' + LETTERS[rightPos] + ') ' + it.q.answers[it.q.correct]));
      const meta = 'Dział: ' + it.q.section + ' · Źródło: ' + it.q.source + (it.q.note ? ' · Uwaga: ' + it.q.note : '');
      li.appendChild(el('p', 'meta', meta));
      list.appendChild(li);
    });

    state.wrongQuestions = wrongItems.map((it) => it.q);
    show('screen-result');
    renderHistory();
  }

  function modeName(bank, mode) {
    return bank.modePrefix + ({
      full: 'Pełny test',
      exam50: 'Test Oficerski - 50 pytań',
      custom: 'Test własny',
      retry: 'Powtórka błędnych'
    }[mode] || mode);
  }

  // Simple inline message instead of window.alert (alerts block the page)
  function alertBox(msg) {
    $('custom-available').textContent = msg;
  }

  // --- start screen ---
  let customBank = null;  // bank the custom form currently shows
  let browseBank = BANKS.tsw;

  function runMode(bank, mode) {
    if (mode === 'full') {
      // shuffleQuestions: new order on every start (vehicles are stored grouped by type,
      // so without it the full vehicle test would be trivially predictable).
      startQuiz(bank, 'full', settings.shuffleQuestions ? shuffle(bank.questions) : bank.questions.slice());
    } else if (mode === 'exam50') {
      startQuiz(bank, 'exam50', shuffle(bank.questions).slice(0, EXAM_SIZE));
    } else if (mode === 'browse') {
      clearTimers();
      openBrowse(bank);
    } else if (mode === 'custom') {
      toggleCustom(bank);
    }
  }

  // One form serves every bank: it is moved under the clicked bank's menu and refilled.
  function toggleCustom(bank) {
    const form = $('custom-form');
    if (!form.hidden && customBank === bank) {
      form.hidden = true;
      return;
    }
    customBank = bank;
    document.querySelector('.mode-list[data-bank="' + bank.id + '"]').after(form);
    $('custom-legend').textContent = bank.sectionsLabel;
    $('custom-skip-ds-row').hidden = !bank.hasStatus;
    $('custom-skip-ds').checked = false;
    $('custom-shuffle-q').checked = !!settings.shuffleQuestions;
    renderSections(bank);
    form.hidden = false;
    updateAvailable();
  }

  function customSelection() {
    const bank = customBank;
    const chosen = [...document.querySelectorAll('#section-list input:checked')].map((i) => i.value);
    let qs = bank.questions.filter((q) => chosen.includes(q.section));
    if ($('custom-skip-ds').checked) qs = qs.filter((q) => q.status !== 'DS');
    if ($('custom-only-wrong').checked) {
      const pool = new Set(load(bank.wrongIds, []));
      qs = qs.filter((q) => pool.has(q.id));
    }
    return qs;
  }

  function updateAvailable() {
    const n = customSelection().length;
    $('custom-available').textContent = 'Dostępnych pytań: ' + n + '.';
  }

  function renderSections(bank) {
    const box = $('section-list');
    box.replaceChildren();
    bank.sections.forEach((s) => {
      const count = bank.questions.filter((q) => q.section === s).length;
      const label = el('label', 'check');
      const input = el('input');
      input.type = 'checkbox';
      input.value = s;
      input.checked = true;
      input.addEventListener('change', updateAvailable);
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + s + ' (' + count + ')'));
      box.appendChild(label);
    });
  }

  // Each bank has its own card: #history-card-<bank>, #history-list-<bank>.
  function renderHistory() {
    Object.values(BANKS).forEach((bank) => {
      const history = load(bank.history, []);
      $('history-card-' + bank.id).hidden = !history.length;
      const list = $('history-list-' + bank.id);
      list.replaceChildren();
      history.slice(0, 10).forEach((h) => {
        const d = new Date(h.date);
        let txt = d.toLocaleString('pl-PL') + ' · ' + modeName(bank, h.mode) + ' · ' + h.ok + '/' + h.total + ' (' + h.pct + '%) · ' + fmtTime(h.time);
        if (h.passed === true) txt += ' · zaliczony';
        if (h.passed === false) txt += ' · niezaliczony';
        list.appendChild(el('li', null, txt));
      });
    });
  }

  // --- browse screen: all questions with the correct answer highlighted ---
  function openBrowse(bank) {
    browseBank = bank;
    const sel = $('browse-section');
    const all = el('option', null, bank.sectionAll);
    all.value = '';
    sel.replaceChildren(all);
    bank.sections.forEach((s) => {
      const o = el('option', null, s);
      o.value = s;
      sel.appendChild(o);
    });
    $('browse-section-label').textContent = bank.sectionLabel;
    $('browse-search').value = '';
    $('browse-search').placeholder = bank.searchHint;
    show('screen-browse');
    renderBrowse();
  }

  function renderBrowse() {
    const bank = browseBank;
    const term = $('browse-search').value.trim().toLowerCase();
    const sec = $('browse-section').value;
    const onlyCorrect = $('browse-only-correct').checked;
    const list = $('browse-list');
    list.replaceChildren();
    let shown = 0;
    let lastSection = null;
    bank.questions.forEach((q) => {
      if (sec && q.section !== sec) return;
      // Vehicles: the question text is the same within a type and distractors are other vehicles,
      // so only the correct name is searched (otherwise "T-72" would list unrelated vehicles).
      const haystack = bank.searchCorrectOnly ? q.answers[q.correct] : plainQuestion(q.question) + ' ' + q.answers.join(' ');
      if (term && !haystack.toLowerCase().includes(term)) return;
      if (q.section !== lastSection) {
        lastSection = q.section;
        list.appendChild(el('h2', 'browse-section-title', q.section));
      }
      shown++;
      const item = el('div', 'browse-item');
      const head = questionNodes(el('p', 'q'), q.question, q.id + '. ');
      head.appendChild(statusBadge(q.status));
      item.appendChild(head);
      if (imagesOf(q).length) item.appendChild(galleryNode(q, true));
      const ul = el('ul');
      q.answers.forEach((a, i) => {
        if (onlyCorrect && i !== q.correct) return;
        ul.appendChild(el('li', i === q.correct ? 'correct' : null, LETTERS[i] + ') ' + a));
      });
      item.appendChild(ul);
      item.appendChild(el('p', 'meta', 'Źródło: ' + q.source + (q.note ? ' · Uwaga: ' + q.note : '')));
      list.appendChild(item);
    });
    $('browse-count').textContent = 'Wyświetlono pytań: ' + shown + ' z ' + bank.questions.length + '.';
  }

  function bindBrowse() {
    $('browse-search').addEventListener('input', renderBrowse);
    $('browse-section').addEventListener('change', renderBrowse);
    $('browse-only-correct').addEventListener('change', renderBrowse);
  }

  // --- knowledge base: question + answer study material (knowledge.js, generated from PDFs) ---
  const KNOWLEDGE = window.KNOWLEDGE || {};
  let kbDoc = null;

  // Two document types: 'qa' (question cards from "Pigułka") and 'timeline' (date table, rows).
  const KB_TYPES = {
    qa: {
      rows: (s) => s.items,
      sectionName: (s) => s.no + '. ' + s.title,
      sectionLabel: 'Dział',
      sectionAll: 'Wszystkie działy',
      searchLabel: 'Szukaj w pytaniach, datach i odpowiedziach',
      searchHint: 'np. Piłsudski, 1920, oskrzydlenie',
      countLabel: 'Wyświetlono pytań: ',
      text: (it) => [it.no, it.question, it.answer, it.details, it.why, it.short || ''].concat(it.dates.map((d) => d.date + ' ' + d.label)).join(' ')
    },
    timeline: {
      rows: (s) => s.rows,
      sectionName: (s) => s.title,
      sectionLabel: 'Okres',
      sectionAll: 'Wszystkie okresy',
      searchLabel: 'Szukaj w datach i wydarzeniach',
      searchHint: 'np. 1410, unia, Solidarność',
      countLabel: 'Wyświetlono dat: ',
      text: (r) => r.date + ' ' + r.event
    }
  };
  const kbType = (doc) => KB_TYPES[doc.type] || KB_TYPES.qa;

  function kbItems(doc) {
    return doc.sections.reduce((n, s) => n + kbType(doc).rows(s).length, 0);
  }

  // Wraps every occurrence of term in <mark> using text nodes only (content never parsed as HTML).
  function highlight(target, text, term) {
    if (!term) {
      target.textContent = text;
      return target;
    }
    const lower = text.toLowerCase();
    let last = 0;
    let idx = lower.indexOf(term);
    while (idx >= 0) {
      target.appendChild(document.createTextNode(text.slice(last, idx)));
      target.appendChild(el('mark', null, text.slice(idx, idx + term.length)));
      last = idx + term.length;
      idx = lower.indexOf(term, last);
    }
    target.appendChild(document.createTextNode(text.slice(last)));
    return target;
  }

  function openKnowledge(id) {
    const doc = KNOWLEDGE[id];
    if (!doc) return;
    kbDoc = doc;
    $('kb-title').textContent = doc.title;
    $('kb-subtitle').textContent = doc.subtitle;
    const type = kbType(doc);
    $('kb-section-label').textContent = type.sectionLabel;
    $('kb-search-label').textContent = type.searchLabel;
    $('kb-search').placeholder = type.searchHint;
    const sel = $('kb-section');
    const all = el('option', null, type.sectionAll);
    all.value = '';
    sel.replaceChildren(all);
    // option value = section index (timeline periods have no number)
    doc.sections.forEach((s, i) => {
      const o = el('option', null, type.sectionName(s));
      o.value = String(i);
      sel.appendChild(o);
    });
    $('kb-only-key-row').hidden = doc.type !== 'timeline';
    $('kb-only-key').checked = false;
    $('kb-search').value = '';
    show('screen-kb');
    renderKnowledge();
  }

  function renderKnowledge() {
    const doc = kbDoc;
    const term = $('kb-search').value.trim().toLowerCase();
    const sec = $('kb-section').value;
    const type = kbType(doc);
    const onlyKey = doc.type === 'timeline' && $('kb-only-key').checked;
    const list = $('kb-list');
    list.replaceChildren();
    let shown = 0;
    doc.sections.forEach((s, si) => {
      if (sec && String(si) !== sec) return;
      const items = type.rows(s).filter((it) => {
        if (onlyKey && !it.key) return false;
        return !term || type.text(it).toLowerCase().includes(term);
      });
      if (!items.length) return;
      list.appendChild(el('h2', 'browse-section-title', type.sectionName(s)));
      if (doc.type === 'timeline') {
        shown += items.length;
        list.appendChild(timelineTable(items, term));
        return;
      }
      items.forEach((it) => {
        shown++;
        const card = el('article', 'kb-item');
        const head = el('h3', 'kb-q');
        head.appendChild(el('span', 'kb-no', it.no));
        head.appendChild(highlight(el('span'), it.question, term));
        card.appendChild(head);
        if (it.dates.length) {
          const dates = el('ul', 'kb-dates');
          it.dates.forEach((d) => {
            const li = el('li');
            li.appendChild(highlight(el('strong', 'kb-date'), d.date, term));
            if (d.label) li.appendChild(highlight(el('span', 'kb-date-label'), d.label, term));
            dates.appendChild(li);
          });
          card.appendChild(dates);
        }
        card.appendChild(highlight(el('p', 'kb-answer'), it.answer, term));
        if (it.details) card.appendChild(highlight(el('p', 'kb-details'), it.details, term));
        if (it.why) {
          const why = el('p', 'kb-why');
          why.appendChild(el('strong', null, 'Dlaczego o tym mówimy: '));
          why.appendChild(highlight(el('span'), it.why, term));
          card.appendChild(why);
        }
        // "W skrócie": our own summary (who fought whom, who won, how) - not part of the PDF
        if (it.short) {
          const short = el('p', 'kb-short');
          short.appendChild(el('strong', null, 'W skrócie: '));
          short.appendChild(highlight(el('span'), it.short, term));
          card.appendChild(short);
        }
        list.appendChild(card);
      });
    });
    $('kb-count').textContent = type.countLabel + shown + ' z ' + kbItems(doc) + '.';
  }

  // Kalendarium: one table per period; bold row = "absolutne minimum" in the source PDF.
  function timelineTable(rows, term) {
    const table = el('table', 'kb-timeline');
    const body = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr', r.key ? 'is-key' : null);
      tr.appendChild(highlight(el('th', 'kb-date'), r.date, term));
      tr.appendChild(highlight(el('td'), r.event, term));
      body.appendChild(tr);
    });
    table.appendChild(body);
    return table;
  }

  function bindKnowledge() {
    $('kb-search').addEventListener('input', renderKnowledge);
    $('kb-section').addEventListener('change', renderKnowledge);
    $('kb-only-key').addEventListener('change', renderKnowledge);
    document.querySelectorAll('.mode[data-kb]').forEach((b) => {
      const doc = KNOWLEDGE[b.dataset.kb];
      $('count-kb-' + b.dataset.kb).textContent = doc ? kbItems(doc) : 0;
      b.addEventListener('click', () => {
        clearTimers();
        openKnowledge(b.dataset.kb);
      });
    });
  }

  function bindSettings() {
    const delay = $('set-delay');
    delay.value = String(settings.delay);
    delay.addEventListener('change', () => {
      settings.delay = Number(delay.value);
      save(STORE.settings, settings);
    });
    const map = { 'set-feedback': 'feedback', 'set-sound': 'sound', 'set-shuffle-a': 'shuffleAnswers', 'set-shuffle-q': 'shuffleQuestions', 'set-status': 'showStatus' };
    Object.keys(map).forEach((id) => {
      const input = $(id);
      input.checked = !!settings[map[id]];
      input.addEventListener('change', () => {
        settings[map[id]] = input.checked;
        save(STORE.settings, settings);
      });
    });
  }

  function goHome() {
    clearTimers();
    if (state) state.locked = true;
    show('screen-start');
    renderHistory();
  }

  function init() {
    $('count-all').textContent = BANKS.tsw.questions.length;
    $('count-vehicles').textContent = BANKS.vehicles.questions.length;
    $('count-patent').textContent = BANKS.patent.questions.length;
    bindSettings();
    bindBrowse();
    bindKnowledge();
    renderHistory();

    document.querySelectorAll('.mode[data-mode]').forEach((b) => {
      b.addEventListener('click', () => runMode(BANKS[b.closest('.mode-list').dataset.bank], b.dataset.mode));
    });
    $('sections-all').addEventListener('click', () => {
      document.querySelectorAll('#section-list input').forEach((i) => { i.checked = true; });
      updateAvailable();
    });
    $('sections-none').addEventListener('click', () => {
      document.querySelectorAll('#section-list input').forEach((i) => { i.checked = false; });
      updateAvailable();
    });
    ['custom-skip-ds', 'custom-only-wrong'].forEach((id) => $(id).addEventListener('change', updateAvailable));
    $('custom-form').addEventListener('submit', (e) => {
      e.preventDefault();
      let qs = customSelection();
      if ($('custom-shuffle-q').checked) qs = shuffle(qs);
      const n = parseInt($('custom-count').value, 10);
      if (n > 0) qs = qs.slice(0, n);
      startQuiz(customBank, 'custom', qs);
    });

    // Every non-start screen is opened from the menu, so "back" returns to the menu.
    $('btn-back').addEventListener('click', goHome);
    $('r-menu').addEventListener('click', goHome);
    $('r-again').addEventListener('click', () => {
      const m = state.mode;
      // exam50/full draw again; custom/retry repeat the same question set
      // (reshuffled for retry, and for custom when shuffleQuestions is on)
      if (m === 'exam50' || m === 'full') runMode(state.bank, m);
      else startQuiz(state.bank, m, m === 'retry' || settings.shuffleQuestions ? shuffle(state.source) : state.source);
    });
    $('r-retry-wrong').addEventListener('click', () => {
      if (state && state.wrongQuestions && state.wrongQuestions.length) {
        startQuiz(state.bank, 'retry', shuffle(state.wrongQuestions));
      }
    });
    Object.values(BANKS).forEach((bank) => {
      $('history-clear-' + bank.id).addEventListener('click', () => {
        save(bank.history, []);
        renderHistory();
      });
    });

    // Photos are created dynamically (quiz, browse, results), so one delegated listener covers all.
    document.addEventListener('click', (e) => {
      if (e.target.classList.contains('q-image') && e.target.src) openLightbox(e.target.src);
    });
    // Any click inside the lightbox (photo or backdrop) closes it.
    $('lightbox').addEventListener('click', closeLightbox);

    // Reloading mid-test loses the progress, so ask first. Browsers show their own generic text;
    // iOS Safari ignores beforeunload, there only the CSS overscroll block applies.
    window.addEventListener('beforeunload', (e) => {
      if ($('screen-quiz').hidden || !state) return;
      e.preventDefault();
      e.returnValue = ''; // legacy browsers need returnValue set to show the prompt
    });

    // Keyboard: letters or digits of the visible answers on the question screen
    document.addEventListener('keydown', (e) => {
      // While the photo is enlarged, keys must not answer a question the user cannot see.
      if ($('lightbox').open) return;
      if ($('screen-quiz').hidden || !state) return;
      // Left/right arrows switch photos of a multi-photo question (also after answering).
      const gallery = $('q-gallery').querySelector('.gallery');
      if (gallery && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const cur = gallery.querySelector('.gallery-dot[aria-current]');
        const dots = Array.from(gallery.querySelectorAll('.gallery-dot'));
        showSlide(gallery, dots.indexOf(cur) + (e.key === 'ArrowRight' ? 1 : -1));
        e.preventDefault();
        return;
      }
      if (state.locked) return;
      const k = e.key.toUpperCase();
      let pos = LETTERS.indexOf(k);
      if (pos < 0 && k >= '1' && k <= '4') pos = Number(k) - 1;
      if (pos >= 0 && pos < state.items[state.index].order.length) choose(pos);
    });

    $('app-version').textContent = 'v' + APP_VERSION;
    $('update-reload').addEventListener('click', hardReload);
    registerServiceWorker();
    startVersionChecks();
  }

  // --- service worker + update detection ---
  // Set by bump-version.sh together with version.json and ?v= in index.html.
  const APP_VERSION = '1.15.1';
  const VERSION_URL = 'version.json';

  // Offline cache only; update detection does not depend on the SW lifecycle.
  // Works only over http(s); opening index.html from disk still works, just without offline cache.
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    navigator.serviceWorker.register('sw.js?v=' + APP_VERSION).catch(() => { /* optional */ });
  }

  // Banner rule: shown only when version.json on the server differs from APP_VERSION
  // of the code running now. After a reload both match, so the banner cannot loop.
  // no-store + a unique query skips the HTTP cache (GitHub Pages: max-age=600);
  // sw.js never caches version.json.
  function checkVersion() {
    if (!location.protocol.startsWith('http')) return;
    if (staleServiceWorker()) $('update-banner').hidden = false;
    fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const remote = data && data.version;
        console.log('[TSW] version check: running =', APP_VERSION, ', server =', remote);
        if (remote && remote !== APP_VERSION) $('update-banner').hidden = false;
      })
      .catch(() => { /* offline */ });
  }

  // Second banner rule: index.html always comes from the network, so new code can run while an
  // older service worker still controls the page (the new one waits: no skipWaiting, and on Android
  // a plain reload does not activate it). That old worker serves its own cached, unversioned files.
  // hardReload unregisters it, so after the reload there is no stale controller and no loop.
  function staleServiceWorker() {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) return false;
    const v = new URL(sw.scriptURL).searchParams.get('v');
    return !!v && v !== APP_VERSION;
  }

  function startVersionChecks() {
    // Drop the cache-busting ?r= added by hardReload from the address bar.
    if (/[?&]r=/.test(location.search)) history.replaceState(null, '', location.pathname);
    checkVersion();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
    setInterval(checkVersion, 10 * 60 * 1000);
  }

  // Always ask: an automatic reload would drop a running test or the result screen.
  // Click: hide banner, drop this app's SW registration and caches, then load the page under
  // a new URL so neither the SW nor the HTTP cache can serve the old index.html.
  // Gotcha: SW registrations and Cache Storage are shared by the whole origin, so on GitHub Pages
  // other apps (/other-repo/) are listed here too. Touch only our own scope and cache prefix
  // (same prefix as CACHE in sw.js), otherwise those apps lose their offline mode.
  async function hardReload() {
    $('update-banner').hidden = true;
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        const scope = new URL('./', location.href).href;
        await Promise.all(regs.filter((r) => r.scope === scope).map((r) => r.unregister()));
      }
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('tsw2026-')).map((k) => caches.delete(k)));
      }
    } catch (e) { /* reload anyway */ }
    location.replace(location.pathname + '?r=' + Date.now());
  }

  init();
})();
