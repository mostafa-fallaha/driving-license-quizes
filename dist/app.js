"use strict";

const app = document.querySelector("#app");
const numberFormat = new Intl.NumberFormat("ar-LB-u-nu-arab");
const timerNumberFormat = new Intl.NumberFormat("ar-LB-u-nu-arab", { minimumIntegerDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("ar-LB-u-nu-arab", {
  dateStyle: "medium",
  timeStyle: "short",
});
const number = (value) => numberFormat.format(value);
const questionsById = new Map(questionBank.map((question) => [question.id, question]));
const categories = {
  all: { label: "كل المواضيع", questions: questionBank },
  rules: { label: "قواعد السير", questions: questionBank.filter((question) => !question.image) },
  signs: { label: "إشارات السير", questions: questionBank.filter((question) => question.image) },
};
const letters = ["أ", "ب", "ج"];
const lengths = [10, 20, 30, "all"];
const mockExam = { label: "امتحان تجريبي", total: 30, passMark: 24, duration: 15 * 60 * 1000 };
const storageKey = "darb-driving-quiz-v1";
const bankPageSize = 18;
const bankFilter = { category: "all", query: "", page: 0 };
const practicalFilter = { category: "all", query: "" };
let practicalMode = "browse";
let practicalPosition = 0;
const practicalCategories = {
  all: "كل المواضيع",
  equipment: "السيارة ومعدّاتها",
  controls: "الأضوية والتحكّم",
  emergencies: "الأعطال والطوارئ",
  road: "السير والأمان",
};
const state = loadState();
let examTimerId;

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function validAnswer(answer) {
  return answer && questionsById.has(answer.id) && [0, 1, 2].includes(answer.guess);
}

function validSession(session) {
  if (!session || typeof session.key !== "string" || !Array.isArray(session.ids) ||
      !session.ids.length || !session.ids.every((id) => questionsById.has(id)) ||
      !Array.isArray(session.answers) || !session.answers.every(validAnswer) ||
      !Number.isInteger(session.index) || session.index < 0 || session.index >= session.ids.length) {
    return false;
  }
  return [session.index, session.index + 1].includes(session.answers.length) &&
    session.answers.every((answer, index) => answer.id === session.ids[index]) &&
    [null, 0, 1, 2].includes(session.selected);
}

function loadState() {
  const blank = { session: null, exam: null, history: [], preferences: { category: "all", length: 10 } };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return blank;
    if (validSession(saved.session)) blank.session = saved.session;
    if (validSession(saved.exam) && saved.exam.category === "exam" &&
        saved.exam.ids.length === mockExam.total && saved.exam.answers.length === saved.exam.index) {
      blank.exam = saved.exam;
    }
    if (Array.isArray(saved.history)) {
      blank.history = saved.history.filter((record) => record && typeof record.key === "string" &&
        Number.isFinite(record.finished) && Math.abs(record.finished) <= 8.64e15 && Array.isArray(record.answers) &&
        (record.answers.length || (record.category === "exam" && record.timedOut === true)) &&
        record.answers.every(validAnswer));
    }
    if (Object.hasOwn(categories, saved.preferences?.category)) {
      blank.preferences.category = saved.preferences.category;
    }
    if (lengths.includes(saved.preferences?.length)) blank.preferences.length = saved.preferences.length;
  } catch {
    return blank;
  }
  return blank;
}

function saveState() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Keep the current quiz usable when browser storage is unavailable or full.
  }
}

function navigate(route) {
  if (location.hash === "#" + route) render();
  else location.hash = route;
}

function render(shouldFocus = true) {
  const [route, id] = location.hash.slice(1).split("/");
  const expired = expireExam();
  if (route === "exam" && expired) {
    navigate(`results/${expired.key}`);
    return;
  }
  let active = route;
  if (route === "quiz" && state.session) {
    renderQuiz();
    active = "home";
  } else if (route === "exam" && state.exam) {
    renderQuiz(true);
    active = "home";
  } else if (route === "bank") {
    renderBank();
  } else if (route === "practical") {
    renderPractical();
  } else if (route === "history") {
    renderHistory();
  } else if (route === "results" && state.history.some((record) => record.key === id)) {
    renderResults(state.history.find((record) => record.key === id));
    active = "history";
  } else {
    renderHome();
    active = "home";
  }

  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (shouldFocus) {
    window.scrollTo(0, 0);
    focusHeading();
  }
}

function focusHeading() {
  const heading = app.querySelector("h1");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function radioOption(name, value, label, selected) {
  return `<label>
    <input class="choice-input" type="radio" name="${name}" value="${value}" ${selected ? "checked" : ""}>
    <span class="choice-display">${label}</span>
  </label>`;
}

function renderHome() {
  app.replaceChildren(document.querySelector("#home-view").content.cloneNode(true));
  const settings = state.preferences;
  const form = app.querySelector("#quiz-setup");
  app.querySelector("#bank-size").textContent = number(questionBank.length);
  app.querySelector("#setup-categories").innerHTML = Object.entries(categories).map(([key, category]) =>
    radioOption("category", key, `<b>${category.label}</b><small>${number(category.questions.length)} سؤالًا</small>`, key === settings.category),
  ).join("");
  app.querySelector("#setup-lengths").innerHTML = lengths.map((length) =>
    radioOption("length", length, length === "all" ? "كل الأسئلة" : number(length), length === settings.length),
  ).join("");

  const mastered = new Set(state.history.flatMap((record) => record.answers.filter(isCorrect).map((answer) => answer.id)));
  const meter = app.querySelector("#home-meter");
  meter.max = questionBank.length;
  meter.value = mastered.size;
  app.querySelector("#mastered-count").textContent = number(mastered.size);
  app.querySelector("#progress-total").textContent = `من ${number(questionBank.length)} سؤالًا`;
  app.querySelector("#attempt-count").textContent = `المحاولات المكتملة: ${number(state.history.length)}`;

  const heroAction = app.querySelector("#hero-action");
  const resume = app.querySelector("#resume-button");
  if (state.session) {
    heroAction.textContent = "تابع الاختبار";
    heroAction.addEventListener("click", () => navigate("quiz"));
    resume.hidden = false;
    resume.addEventListener("click", () => navigate("quiz"));
  } else {
    heroAction.addEventListener("click", () => {
      const heading = app.querySelector("#setup-title");
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    });
  }
  const examAction = app.querySelector("#exam-action");
  examAction.addEventListener("click", startMockExam);
  const resumeExam = app.querySelector("#resume-exam");
  if (state.exam) {
    examAction.textContent = "امتحان تجريبي جديد";
    resumeExam.hidden = false;
    resumeExam.addEventListener("click", () => navigate("exam"));
  }
  form.addEventListener("change", () => {
    const data = new FormData(form);
    settings.category = data.get("category");
    settings.length = data.get("length") === "all" ? "all" : Number(data.get("length"));
    saveState();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const pool = categories[settings.category].questions;
    const questions = shuffled(pool);
    startQuiz(settings.length === "all" ? questions : questions.slice(0, settings.length), settings.category);
  });
}

function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const slot = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[slot]] = [copy[slot], copy[index]];
  }
  return copy;
}

function startQuiz(questions, category) {
  const session = {
    key: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    category,
    ids: questions.map((question) => question.id),
    index: 0,
    answers: [],
    selected: null,
  };
  const isExam = category === "exam";
  if (isExam) {
    session.deadline = Date.now() + mockExam.duration;
    state.exam = session;
    startExamTimer();
  } else {
    state.session = session;
  }
  saveState();
  navigate(isExam ? "exam" : "quiz");
}

function startMockExam() {
  expireExam();
  startQuiz(shuffled(questionBank).slice(0, mockExam.total), "exam");
}

function examTimeRemaining(deadline) {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  return `${timerNumberFormat.format(Math.floor(seconds / 60))}:${timerNumberFormat.format(seconds % 60)}`;
}

function startExamTimer() {
  clearInterval(examTimerId);
  examTimerId = setInterval(updateExamTimer, 1000);
}

function expireExam() {
  const session = state.exam;
  if (!session || Date.now() < session.deadline) return null;
  if (session.selected !== null) {
    session.answers.push({ id: session.ids[session.index], guess: session.selected });
  }
  return saveResult(session, true);
}

function updateExamTimer() {
  const expired = expireExam();
  if (expired) {
    if (location.hash === "#exam") navigate(`results/${expired.key}`);
    else if (["", "#home", "#history"].includes(location.hash)) render(false);
    return;
  }
  const timer = app.querySelector("#exam-timer");
  if (timer && state.exam) timer.textContent = examTimeRemaining(state.exam.deadline);
}

function signImage(question, isLazy = false) {
  if (!question.image) return "";
  return `<figure class="sign-frame">
    <img src="assets/signs/${question.id}.jpg" alt="صورة إشارة السير الخاصة بالسؤال ${number(question.id)}"
      width="573" height="573" ${isLazy ? 'loading="lazy"' : ""} decoding="async">
  </figure>`;
}

function isCorrect(answer) {
  return questionsById.get(answer.id).correct === answer.guess;
}

function renderQuiz(isExam = false) {
  const session = isExam ? state.exam : state.session;
  const id = session.ids[session.index];
  const question = questionsById.get(id);
  const mark = isExam ? undefined : session.answers[session.index];
  const lastQuestion = session.index === session.ids.length - 1;
  const choices = question.choices.map((text, choice) => {
    const correct = mark && choice === question.correct;
    const wrong = mark && choice === mark.guess && !correct;
    const status = correct ? "✓" : wrong ? "✕" : "";
    const selected = (mark?.guess ?? session.selected) === choice;
    return `<button class="answer ${correct ? "is-correct" : wrong ? "is-incorrect" : ""}" type="button"
      data-choice="${choice}" aria-pressed="${selected}" ${mark ? "disabled" : ""}>
      <span class="answer-letter" aria-hidden="true">${letters[choice]}</span>
      <span>${escapeText(text)}</span>
      ${status ? `<span class="answer-state" aria-hidden="true">${status}</span>` : ""}
    </button>`;
  }).join("");
  const position = session.index + 1;
  const total = session.ids.length;
  const feedback = !mark ? "" : isCorrect(mark)
    ? "<strong>إجابة صحيحة.</strong>"
    : `<strong>إجابة غير صحيحة.</strong> الإجابة الصحيحة هي: ${escapeText(question.choices[question.correct])}`;
  const continueLabel = isExam || mark
    ? (lastQuestion ? "عرض النتيجة" : "السؤال التالي")
    : "تأكيد الإجابة";
  app.innerHTML = `
    <section class="screen">
      <div class="quiz-toolbar">
        <strong>السؤال ${number(position)} من ${number(total)}</strong>
        ${isExam ? `<span class="exam-clock">الوقت المتبقي
          <bdi dir="ltr" id="exam-timer" role="timer" aria-label="الوقت المتبقي">${examTimeRemaining(session.deadline)}</bdi>
        </span>` : ""}
        <a class="text-button" href="#home">حفظ وخروج</a>
      </div>
      <progress class="meter" aria-label="الأسئلة المجاب عنها" value="${session.answers.length}" max="${total}"></progress>
      <div class="panel quiz-panel">
        <span class="category-tag">${isExam ? mockExam.label : categories[question.image ? "signs" : "rules"].label}</span>
        <h1 id="question-prompt">${escapeText(question.prompt)}</h1>
        ${signImage(question)}
        <div class="answer-list" role="group" aria-labelledby="question-prompt">${choices}</div>
        <div class="quiz-bottom">
          ${isExam ? "" : `<p class="feedback ${mark && !isCorrect(mark) ? "wrong" : ""}" tabindex="-1">${feedback}</p>`}
          <button class="button button-primary" type="button" id="quiz-continue"
            ${!mark && session.selected === null ? "disabled" : ""}>
            ${continueLabel}
          </button>
        </div>
      </div>
    </section>`;

  const continueButton = app.querySelector("#quiz-continue");
  const answers = app.querySelectorAll(".answer");
  const canAnswer = () => {
    if (!isExam) return true;
    updateExamTimer();
    return session === state.exam;
  };
  for (const control of answers) {
    control.addEventListener("click", () => {
      if (!canAnswer()) return;
      session.selected = Number(control.dataset.choice);
      for (const option of answers) option.setAttribute("aria-pressed", String(option === control));
      continueButton.disabled = false;
      saveState();
    });
  }
  continueButton.addEventListener("click", () => {
    if (!canAnswer()) return;
    if (!mark) {
      if (session.selected === null) return;
      session.answers.push({ id, guess: session.selected });
      if (!isExam) {
        saveState();
        renderQuiz();
        app.querySelector(".feedback").focus();
        return;
      }
    }
    if (lastQuestion) {
      const record = saveResult(session);
      navigate(`results/${record.key}`);
    } else {
      session.index++;
      session.selected = null;
      saveState();
      renderQuiz(isExam);
      window.scrollTo(0, 0);
      focusHeading();
    }
  });
}

function saveResult(session, timedOut = false) {
  const record = {
    key: session.key,
    category: session.category,
    answers: session.answers,
    finished: timedOut ? session.deadline : Date.now(),
    timedOut,
  };
  state.history.unshift(record);
  if (session.category === "exam") {
    clearInterval(examTimerId);
    state.exam = null;
  } else {
    state.session = null;
  }
  saveState();
  return record;
}

function renderResults(record) {
  const correct = record.answers.filter(isCorrect).length;
  const incorrect = record.answers.filter((answer) => !isCorrect(answer));
  const isExam = record.category === "exam";
  const total = isExam ? mockExam.total : record.answers.length;
  const passed = correct >= mockExam.passMark;
  const review = incorrect.map((answer) => {
    const question = questionsById.get(answer.id);
    return `<details class="review-record">
      <summary><bdi>${number(question.id)}.</bdi> ${escapeText(question.prompt)}</summary>
      <div class="record-body">
        ${signImage(question, true)}
        <p><strong class="wrong-text">إجابتك:</strong> ${escapeText(question.choices[answer.guess])}</p>
        <p><strong class="correct-text">الإجابة الصحيحة:</strong> ${escapeText(question.choices[question.correct])}</p>
      </div>
    </details>`;
  }).join("");
  app.innerHTML = `
    <section class="screen">
      <div class="panel results">
        <h1>${isExam ? "نتيجة الامتحان التجريبي" : "نتيجة الاختبار"}</h1>
        <p>أجبت بشكل صحيح عن ${number(correct)} من ${number(total)} سؤالًا.</p>
        ${isExam && record.timedOut === true ? `<p>انتهى الوقت، وتم تسليم الامتحان تلقائيًا. الأسئلة بلا إجابة: ${number(total - record.answers.length)}.</p>` : ""}
        ${isExam ? `<div class="exam-outcome ${passed ? "exam-passed" : "exam-failed"}">
          <strong>${passed ? "ناجح" : "راسب"}</strong>
          <p>الحد الأدنى للنجاح ${number(mockExam.passMark)} من ${number(mockExam.total)}.</p>
        </div>` : ""}
        <div class="stats-grid">
          <div class="stat"><b>${number(Math.round(correct / total * 100))}٪</b><span>النتيجة</span></div>
          <div class="stat"><b>${number(correct)}</b><span>إجابات صحيحة</span></div>
          <div class="stat"><b>${number(incorrect.length)}</b><span>إجابات خاطئة</span></div>
        </div>
        <div class="actions">
          <a class="button button-primary" href="#home">العودة إلى التدريب</a>
          ${isExam ? '<button class="button button-secondary" id="new-exam" type="button">امتحان تجريبي جديد</button>' : ""}
          ${incorrect.length ? '<button class="button button-secondary" id="retry-missed" type="button">أعد الأسئلة الخاطئة</button>' : ""}
        </div>
      </div>
      ${incorrect.length ? `<section class="review"><h2>راجع إجاباتك الخاطئة</h2><div class="record-list">${review}</div></section>` : ""}
    </section>`;
  app.querySelector("#new-exam")?.addEventListener("click", startMockExam);
  app.querySelector("#retry-missed")?.addEventListener("click", () => {
    startQuiz(shuffled(incorrect.map((answer) => questionsById.get(answer.id))), "review");
  });
}

function renderHistory() {
  const entries = state.history.map((record) => {
    const date = new Date(record.finished);
    const isExam = record.category === "exam";
    const label = isExam ? mockExam.label : categories[record.category]?.label ?? "مراجعة الأخطاء";
    const total = isExam ? mockExam.total : record.answers.length;
    return `<article class="record">
      <div>
        <strong>${label} · ${number(record.answers.filter(isCorrect).length)} من ${number(total)}</strong>
        <time datetime="${date.toISOString()}">${dateFormat.format(date)}</time>
      </div>
      <a class="button button-secondary" href="#results/${escapeText(record.key)}">عرض النتيجة</a>
    </article>`;
  }).join("");
  app.innerHTML = `
    <section class="screen">
      <div class="screen-heading"><h1>سجلّ التدريب</h1><p>نتائج الاختبارات المكتملة على هذا المتصفّح.</p></div>
      ${entries ? `<div class="record-list">${entries}</div>` : `<div class="panel empty-state">
        <p>ستظهر نتيجتك هنا بعد إكمال أول اختبار.</p>
        <a class="button button-primary" href="#home">ابدأ التدريب</a>
      </div>`}
    </section>`;
}

function normalizeSearch(query) {
  return query.toLowerCase().normalize("NFC")
    .replace(/[\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[٠-٩]/g, (digit) => "٠١٢٣٤٥٦٧٨٩".indexOf(digit))
    .replace(/[۰-۹]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹".indexOf(digit))
    .trim();
}

function renderPractical() {
  app.innerHTML = `
    <section class="screen practical-screen">
      <header class="practical-header">
        <div class="practical-intro">
          <p class="practical-kicker">الامتحان العملي</p>
          <h1>دلني و خبرني</h1>
          <p>راجع أسئلة الفاحص بالصور، أو جرّب تجاوب قبل ما تشوف الجواب.</p>
          <div class="practical-modes" role="group" aria-label="طريقة المراجعة">
            <button type="button" data-practical-mode="browse" aria-controls="practical-list"
              aria-pressed="${practicalMode === "browse"}">الأسئلة والأجوبة</button>
            <button type="button" data-practical-mode="cards" aria-controls="practical-deck"
              aria-pressed="${practicalMode === "cards"}">بطاقات المراجعة</button>
          </div>
        </div>
        <div class="practical-art" aria-hidden="true">
          <img src="assets/practical/dashboard-gauges.webp" width="1536" height="1024" alt="">
          <img src="assets/practical/front-headlight.webp" width="1536" height="1024" alt="">
        </div>
      </header>
      <div class="practical-layout">
        <aside class="panel practical-tools" aria-label="تصفية الأسئلة">
          <label class="bank-search practical-search">ابحث بالأسئلة والأجوبة
            <input id="practical-query" type="search" placeholder="مثلاً فرام أو إطارات">
          </label>
          <div class="practical-filters" role="group" aria-label="مواضيع الامتحان العملي">
            ${Object.entries(practicalCategories).map(([key, label]) => `<button
              class="button button-secondary" type="button" data-practical-filter="${key}"
              aria-pressed="${practicalFilter.category === key}">${label}</button>`).join("")}
          </div>
        </aside>
        <div class="practical-content">
          <p class="bank-info" id="practical-count" role="status"></p>
          <p class="panel empty-state" id="practical-empty" hidden>ما في أسئلة مطابقة للبحث.</p>
          <div class="practical-list" id="practical-list">
            ${practicalTopics.map(({ title, category, questions }) => `
              <section class="panel practical-topic" data-practical-topic="${category}">
                <h2>${escapeText(title)}</h2>
                ${questions.map(({ prompt, answer }) => `
                  <details class="practical-question">
                    <summary>${escapeText(prompt)}</summary>
                    <div class="record-body practical-answer">${answer}</div>
                  </details>`).join("")}
              </section>`).join("")}
          </div>
          <section class="practical-deck" id="practical-deck" aria-label="بطاقات المراجعة" hidden>
            <div class="practical-deck-heading">
              <p id="practical-card-topic"></p>
              <p id="practical-card-position" role="status"></p>
            </div>
            <progress class="meter practical-meter" id="practical-card-progress" aria-label="الموقع بين البطاقات"></progress>
            <article class="panel practical-card" id="practical-card">
              <div class="practical-card-face" id="practical-card-front">
                <h2 id="practical-card-prompt" tabindex="-1"></h2>
              </div>
              <div class="record-body practical-answer" id="practical-card-answer" hidden></div>
            </article>
            <div class="practical-card-nav" role="group" aria-label="التحكّم بالبطاقات">
              <button class="button button-secondary" id="practical-previous" type="button">السابقة</button>
              <button class="button button-primary" id="practical-reveal" type="button"
                aria-expanded="false" aria-controls="practical-card-answer">اعرض الجواب</button>
              <button class="button button-secondary" id="practical-next" type="button">التالية</button>
            </div>
          </section>
        </div>
      </div>
    </section>`;

  const search = app.querySelector("#practical-query");
  const count = app.querySelector("#practical-count");
  const empty = app.querySelector("#practical-empty");
  const list = app.querySelector("#practical-list");
  const deck = app.querySelector("#practical-deck");
  const cardTopic = app.querySelector("#practical-card-topic");
  const cardPosition = app.querySelector("#practical-card-position");
  const cardProgress = app.querySelector("#practical-card-progress");
  const card = app.querySelector("#practical-card");
  const cardFront = app.querySelector("#practical-card-front");
  const cardPrompt = app.querySelector("#practical-card-prompt");
  const cardAnswer = app.querySelector("#practical-card-answer");
  const reveal = app.querySelector("#practical-reveal");
  const previous = app.querySelector("#practical-previous");
  const next = app.querySelector("#practical-next");
  const filters = app.querySelectorAll("[data-practical-filter]");
  const modes = app.querySelectorAll("[data-practical-mode]");
  const topics = Array.from(app.querySelectorAll("[data-practical-topic]"), (section) => {
    const title = section.querySelector("h2").textContent;
    return {
      section,
      category: section.dataset.practicalTopic,
      questions: Array.from(section.querySelectorAll("details"), (details) => ({
        details,
        title,
        prompt: details.querySelector("summary").textContent,
        answer: details.querySelector(".practical-answer").innerHTML,
        index: normalizeSearch(`${title} ${details.textContent}`),
      })),
    };
  });
  let matchingQuestions = [];
  let cardFlip;

  function showAnswer(visible) {
    cardFront.hidden = visible;
    cardAnswer.hidden = !visible;
    reveal.textContent = visible ? "ارجع للسؤال" : "اعرض الجواب";
    reveal.setAttribute("aria-expanded", String(visible));
    if (visible && !cardAnswer.hasChildNodes()) cardAnswer.innerHTML = matchingQuestions[practicalPosition].answer;
  }

  function cancelCardFlip() {
    cardFlip?.cancel();
    cardFlip = null;
  }

  function animateCard(from, to, duration, easing) {
    return card.animate([from, to].map((angle) => ({
      transform: `perspective(1100px) rotateY(${angle}deg)`,
    })), { duration, easing, fill: "both" });
  }

  function flipCard() {
    if (cardFlip) return;
    const visible = cardAnswer.hidden;
    if (typeof card.animate !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      showAnswer(visible);
      return;
    }

    const edge = visible ? -90 : 90;
    const turn = animateCard(0, edge, 170, "ease-in");
    cardFlip = turn;
    turn.onfinish = () => {
      if (cardFlip !== turn || !card.isConnected) return;
      // Swap faces with the card edge-on so tall answers can use their natural height.
      showAnswer(visible);
      turn.cancel();
      const settle = animateCard(-edge, 0, 210, "ease-out");
      cardFlip = settle;
      settle.onfinish = () => {
        if (cardFlip === settle) cancelCardFlip();
      };
    };
  }

  function showCard() {
    cancelCardFlip();
    const total = matchingQuestions.length;
    const { title, prompt } = matchingQuestions[practicalPosition];
    cardTopic.textContent = title;
    cardPrompt.textContent = prompt;
    cardPosition.textContent = `بطاقة ${number(practicalPosition + 1)} من ${number(total)}`;
    cardProgress.max = total;
    cardProgress.value = practicalPosition + 1;
    cardAnswer.textContent = "";
    showAnswer(false);
    previous.disabled = practicalPosition === 0;
    next.disabled = total === 1;
    next.textContent = practicalPosition === total - 1 && total > 1 ? "من الأوّل" : "التالية";
  }

  function showMode() {
    const cards = practicalMode === "cards";
    const hasMatches = matchingQuestions.length > 0;
    list.hidden = cards || !hasMatches;
    deck.hidden = !cards || !hasMatches;
    count.hidden = cards && hasMatches;
    empty.hidden = hasMatches;
    if (!deck.hidden) showCard();
    else cancelCardFlip();
  }

  function updatePractical() {
    const terms = normalizeSearch(practicalFilter.query).split(/\s+/).filter(Boolean);
    matchingQuestions = [];
    for (const { section, category, questions } of topics) {
      const matchingCategory = practicalFilter.category === "all" || practicalFilter.category === category;
      const before = matchingQuestions.length;
      for (const question of questions) {
        question.details.hidden = !matchingCategory || !terms.every((term) => question.index.includes(term));
        if (!question.details.hidden) matchingQuestions.push(question);
      }
      section.hidden = matchingQuestions.length === before;
    }
    const total = matchingQuestions.length;
    if (practicalPosition >= total) practicalPosition = 0;
    count.textContent = total === 1 ? "سؤال واحد" : `${number(total)} سؤالًا`;
    showMode();
  }

  search.value = practicalFilter.query;
  search.addEventListener("input", () => {
    practicalFilter.query = search.value;
    practicalPosition = 0;
    updatePractical();
  });
  for (const filter of filters) {
    filter.addEventListener("click", () => {
      if (practicalFilter.category === filter.dataset.practicalFilter) return;
      practicalFilter.category = filter.dataset.practicalFilter;
      practicalPosition = 0;
      for (const control of filters) control.setAttribute("aria-pressed", String(control === filter));
      updatePractical();
    });
  }
  for (const mode of modes) {
    mode.addEventListener("click", () => {
      if (practicalMode === mode.dataset.practicalMode) return;
      practicalMode = mode.dataset.practicalMode;
      for (const control of modes) control.setAttribute("aria-pressed", String(control === mode));
      showMode();
    });
  }
  reveal.addEventListener("click", flipCard);
  previous.addEventListener("click", () => {
    practicalPosition--;
    showCard();
    cardPrompt.focus();
  });
  next.addEventListener("click", () => {
    practicalPosition = (practicalPosition + 1) % matchingQuestions.length;
    showCard();
    cardPrompt.focus();
  });
  updatePractical();
}

const searchIndex = new Map(questionBank.map((question) => [
  question.id, normalizeSearch([question.id, question.prompt, ...question.choices].join(" ")),
]));

function renderBank() {
  app.innerHTML = `
    <section class="screen">
      <div class="screen-heading"><h1>بنك الأسئلة</h1><p>افتح أي سؤال لعرض الخيارات والإجابة الصحيحة.</p></div>
      <label class="bank-search">ابحث في بنك الأسئلة
        <input id="bank-query" type="search" placeholder="رقم السؤال أو كلمة من نصّه">
      </label>
      <div class="bank-filters" role="group" aria-label="نوع الأسئلة">
        ${Object.entries(categories).map(([key, category]) => `<button
          class="button button-secondary" type="button" data-filter="${key}"
          aria-pressed="${bankFilter.category === key}">${category.label}</button>`).join("")}
      </div>
      <p class="bank-info" id="bank-count" role="status"></p>
      <div class="bank-list" id="bank-list"></div>
      <div class="pagination" id="bank-pagination">
        <button class="button button-secondary" type="button" id="previous-bank-page">الصفحة السابقة</button>
        <span id="bank-page"></span>
        <button class="button button-secondary" type="button" id="next-bank-page">الصفحة التالية</button>
      </div>
    </section>`;
  const query = app.querySelector("#bank-query");
  query.value = bankFilter.query;
  query.addEventListener("input", () => {
    bankFilter.query = query.value;
    bankFilter.page = 0;
    updateBank();
  });
  const filters = app.querySelectorAll("[data-filter]");
  for (const filter of filters) {
    filter.addEventListener("click", () => {
      bankFilter.category = filter.dataset.filter;
      bankFilter.page = 0;
      for (const control of filters) control.setAttribute("aria-pressed", String(control === filter));
      updateBank();
    });
  }
  for (const [control, step] of [["#next-bank-page", 1], ["#previous-bank-page", -1]]) {
    app.querySelector(control).addEventListener("click", () => {
      bankFilter.page += step;
      updateBank();
      app.querySelector(".bank-list summary")?.focus();
    });
  }
  updateBank();
}

function updateBank() {
  const query = normalizeSearch(bankFilter.query);
  const pool = categories[bankFilter.category].questions;
  const filtered = query ? pool.filter((question) =>
    /^\d+$/.test(query) ? String(question.id) === query : searchIndex.get(question.id).includes(query)) : pool;
  const page = bankFilter.page;
  const pageCount = Math.ceil(filtered.length / bankPageSize);
  const visible = filtered.slice(page * bankPageSize, (page + 1) * bankPageSize);
  app.querySelector("#bank-count").textContent = `${number(filtered.length)} سؤالًا`;
  app.querySelector("#bank-list").innerHTML = visible.length ? visible.map((question) => `
    <details class="bank-record">
      <summary><bdi>${number(question.id)}.</bdi> ${escapeText(question.prompt)}</summary>
      <div class="record-body">
        ${signImage(question, true)}
        <ol>${question.choices.map((choice, index) => `
          <li ${index === question.correct ? 'class="correct-text"' : ""}>
            ${escapeText(choice)}${index === question.correct ? ' <strong>✓ الإجابة الصحيحة</strong>' : ""}
          </li>`).join("")}</ol>
      </div>
    </details>`).join("") : '<div class="panel empty-state">لا توجد أسئلة مطابقة.</div>';
  app.querySelector("#bank-pagination").hidden = pageCount < 2;
  app.querySelector("#bank-page").textContent = `${number(page + 1)} من ${number(pageCount)}`;
  app.querySelector("#previous-bank-page").disabled = page <= 0;
  app.querySelector("#next-bank-page").disabled = page + 1 >= pageCount;
}

if (state.exam) {
  if (!Number.isFinite(state.exam.deadline)) {
    state.exam.deadline = Date.now() + mockExam.duration;
    saveState();
  }
  startExamTimer();
}
document.addEventListener("visibilitychange", updateExamTimer);
window.addEventListener("hashchange", () => render());
render(false);
