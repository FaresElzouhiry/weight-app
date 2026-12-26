const $ = (id) => document.getElementById(id), root = document.documentElement;
const show = (id, on) => { $(id).hidden = !on; };
const longDate = (d) => new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(d);
const fromDay = (day) => new Date(day + "T12:00");
const today = () => Core.dayOf(new Date());
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const pushable = () => !("noReminders" in root.dataset) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let state, installEvent, noticeTimer, world = null, screen = "today", station = null;

function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function button(label, run, className) {
  const b = make("button", label, className);
  b.type = "button";
  b.onclick = run;
  return b;
}
function drawing(id, viewBox) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), use = document.createElementNS(NS, "use");
  if (viewBox) svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + id);
  svg.append(use);
  return svg;
}
function replay(el, name) { el.classList.remove(name); void el.offsetWidth; el.classList.add(name); }

function say(text, buttons = []) {
  const box = $("notice");
  clearTimeout(noticeTimer);
  box.querySelector("p").textContent = text;
  box.querySelector(".row").replaceChildren(...buttons.map(([label, run]) => button(label, () => { box.hidden = true; run(); })));
  box.hidden = true; void box.offsetWidth; box.hidden = false;
  if (!buttons.length) noticeTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

async function change(fn) {
  state = await Core.update((st) => { fn(st); Core.ensureReviews(st, new Date()); });
  render();
}

/** Lotus petals fly out of the thing that was just completed. */
function celebrate(el) {
  if (!el || still) return;
  const box = el.getBoundingClientRect(), colors = ["#f3a9b5", "#fffaf3", "#ffd95e", "#e8557f"];
  for (let i = 0; i < 26; i++) {
    const petal = make("i", "", "petal"), side = (Math.random() - 0.5) * 340, up = 160 + Math.random() * 260;
    petal.style.left = box.left + box.width / 2 + "px";
    petal.style.top = box.top + box.height / 2 + "px";
    petal.style.background = colors[i % 4];
    document.body.append(petal);
    petal.animate([
      { transform: "translate(-50%, -50%) scale(.2)", opacity: 1 },
      { transform: `translate(${side * 0.7}px, ${-up}px) rotate(${side}deg)`, opacity: 1, offset: 0.4, easing: "ease-in" },
      { transform: `translate(${side}px, 260px) rotate(${side * 3}deg)`, opacity: 0 },
    ], { duration: 1900 + Math.random() * 900, easing: "ease-out" }).onfinish = () => petal.remove();
  }
}

// ---------- Moving between places ----------
const PLACE = { today: "today", weigh: "weigh", food: "food", journey: "journey", letter: "letter", more: "today" };
function go(name, { back = false, long } = {}) {
  if (!(name in PLACE) || (!state.med && name !== "today")) name = "today";
  if (name !== screen && !back) history[screen === "today" ? "pushState" : name === "today" ? "replaceState" : "replaceState"]({ screen: name }, "");
  screen = name;
  root.dataset.screen = name;
  for (const el of document.querySelectorAll("[data-for]")) {
    el.hidden = el.dataset.for !== name;
    if (!el.hidden) replay(el, "enter");
  }
  $("body").scrollTop = 0;
  if (!$("notice").querySelector("button")) $("notice").hidden = true;
  if (name === "journey") station = null;
  if (name !== "weigh") draft = false;
  render();
  replay($("top"), "enter");
  if (world) world.go(PLACE[name], long);
}
addEventListener("popstate", () => { if (state) go("today", { back: true }); });
const home = () => (history.state && history.state.screen !== "today" ? history.back() : go("today"));
for (const b of $("nav").children) b.onclick = () => { buzz(8); if (b.dataset.go === "today") home(); else go(b.dataset.go); };
$("back").onclick = home;
$("gear").onclick = () => go("more");

// ---------- Today: one thing at a time ----------
const later = (id) => localStorage.getItem("later-" + id) === today();
const snooze = (id) => () => { localStorage.setItem("later-" + id, today()); render(); };
function list(items) {
  const ol = make("ol", "", "steps");
  ol.append(...items.map(([text, icon]) => { const li = make("li"); li.append(make("span", text)); if (icon) li.append(drawing(icon)); return li; }));
  return ol;
}
const APPLE_STEPS = [["دوسي على زرار المشاركة في المتصفح", "i-share"], ["اختاري «إضافة إلى الشاشة الرئيسية»", "i-plus"], ["افتحي التطبيق من الأيقونة الجديدة", "i-boat"]];
const CHROME_STEPS = [["افتحي الرابط من Chrome"], ["دوسي على التلات نقط فوق"], ["اختاري «التثبيت» أو «إضافة إلى الشاشة الرئيسية»"]];

async function install() {
  if (installEvent) { const e = installEvent; installEvent = null; await e.prompt(); render(); }
  else say(apple ? "من زرار المشاركة في المتصفح، اختاري «إضافة إلى الشاشة الرئيسية»." : "من Chrome، دوسي على التلات نقط فوق، واختاري «التثبيت».");
}
const setMed = (med) => async () => {
  await change((st) => { st.med = med; st.stageStart = st.stageStart || today(); });
  if (world) world.cheer();
  replay(document.querySelector("[data-for=today]"), "enter");
};
async function answer(a) {
  await change((st) => { st.done[today()] = { a, stage: Core.stageOf(st) }; });
  if (a !== "no") { if (world) world.lantern(); buzz([20, 60, 30]); }
  if (a === "yes") celebrate($("marks"));
  say({ yes: "برافو عليكي. نورتي فانوس جديد.", half: "كويس، نص خطوة أحسن من مفيش.", no: "ولا يهمك، بكرة يوم جديد." }[a]);
}

function task() {
  const now = new Date(), step = Core.STAGES[Core.stageOf(state)];
  if (apple && !installed() && !later("install")) return { id: "install", title: "ثبتي التطبيق الأول", text: [list(APPLE_STEPS)], buttons: [["بعدين", snooze("install")]] };
  if (!state.med) return { id: "med", title: "سؤال قبل ما نبحر", text: ["عندك سكر بتاخدي له دوا أو إنسولين، أو مشكلة في الكلى أو القلب؟"],
    buttons: [["أيوه", setMed("hold")], ["لا", setMed("ok")], ["مش متأكدة", setMed("hold")]] };
  if (installEvent && !installed() && !later("install")) return { id: "install", title: "خلي المركب قريبة", text: ["ثبتي التطبيق، وهتلاقي أيقونته على شاشة الموبايل."],
    buttons: [["بعدين", snooze("install")], ["تثبيت", install, "main"]] };
  if (pushable() && !state.sub && Notification.permission !== "denied" && !later("remind")) return { id: "remind", title: "أفكرك في المواعيد؟", text: ["هبعتلك إشعار وقت الوزن والأكل، مرتين أو تلاتة في اليوم."],
    buttons: [["بعدين", snooze("remind")], ["شغلي التذكير", enableReminders, "main"]] };
  const id = Core.nextTask(state, now), hour = now.getHours();
  return { id, ...{
    review: { title: "وصلك جواب", text: ["ملخص الأسبوع جاهز."], buttons: [["افتحي الجواب", () => go("letter"), "main"]] },
    weigh: Core.lastWeight(state) ? { title: "النهاردة يوم الميزان", text: ["بعد الحمام وقبل الفطار."], buttons: [["سجلي وزنك", () => go("weigh"), "main"]] }
      : { title: "نبدأ بوزنك", text: ["أحسن وقت الصبح، بعد الحمام وقبل الفطار."], buttons: [["سجلي وزنك", () => go("weigh"), "main"]] },
    food: { title: "كلتي إيه النهاردة؟", text: ["دوسي على الأطباق وخلاص."], buttons: [["سجلي أكلك", () => go("food"), "main"]] },
    night: { title: step.title, text: [step.ask || ""], buttons: [["أيوه", () => answer("yes")], ["نص نص", () => answer("half")], ["لا", () => answer("no")]] },
    done: hour >= 4 && hour < 12 ? { title: "النيل رايق الصبح", text: ["مفيش حاجة مطلوبة دلوقتي. بعد الغدا هسألك كلتي إيه."], buttons: [] }
      : { title: "خلصتي النهاردة", text: [step.ask && hour < 20 && !(state.done[today()]) ? "فاضل سؤال واحد بالليل." : "ارتاحي، والمركب ماشية."], buttons: [] },
  }[id] };
}

let shownTask = "", marksDone = null;
function renderToday(day) {
  const t = task();
  $("taskTitle").textContent = t.title;
  $("taskText").replaceChildren(...t.text.map((x) => (typeof x === "string" ? make("p", x) : x)));
  $("taskBtns").replaceChildren(...t.buttons.map(([label, run, cls]) => button(label, (e) => { buzz(10); run(e); }, cls)));
  if (shownTask && shownTask !== t.id && screen === "today") replay(document.querySelector("[data-for=today]"), "enter");
  shownTask = t.id;
  if (!state.med) return $("marks").replaceChildren();
  const stage = Core.stageOf(state), a = state.done[day], rows = [["الوزن", "i-scale", state.weights[day], () => go("weigh")], ["الأكل", "i-dish", (state.foods[day] || []).length, () => go("food")]];
  if (Core.STAGES[stage].ask) rows.push(["الخطوة", "i-lantern", a && a.stage === stage && a.a !== "no", () => go("journey")]);
  const done = rows.map((r) => !!r[2]);
  $("marks").replaceChildren(...rows.map(([label, icon, on, run], i) => {
    const b = button("", run, on ? "done" + (marksDone && !marksDone[i] ? " pop" : "") : "");
    b.append(drawing(icon), label);
    b.setAttribute("aria-label", `${label}: ${on ? "اتسجل" : "لسه"}`);
    return b;
  }));
  marksDone = done;
}

// ---------- Weight: turn the wheel ----------
const NOTCH = Math.PI / 15; // one notch is 100 grams
let draft = false, shownWeight = null, wheelFrom = 0;
const currentWeight = () => Core.parseWeight($("weight").value) || shownWeight || (Core.lastWeight(state) || { value: 75 }).value;
function setDraft(value) {
  const v = Math.round(Math.min(200, Math.max(40, value)) * 10) / 10;
  draft = true;
  if (v !== shownWeight) buzz(6);
  shownWeight = v;
  $("weight").value = v.toFixed(1);
  if (world) world.wheel(-(v - wheelFrom) * 10 * NOTCH);
}
function renderWeight(day, last) {
  if (!draft) {
    const now = state.weights[day] || (last && last.value);
    shownWeight = now || null; wheelFrom = now || 75;
    $("weight").value = now ? now.toFixed(1) : "";
    if (world) world.wheel(0);
  }
  $("lastWeight").textContent = last ? `آخر وزن: ${last.value} كيلو، ${longDate(fromDay(last.day))}` : "لفي الدفة، أو دوسي على الرقم واكتبيه.";
}
for (const [id, by] of [["up", 0.1], ["down", -0.1]]) {
  let timer;
  const stop = () => clearInterval(timer), step = () => setDraft(currentWeight() + by);
  $(id).onclick = (e) => { if (!e.detail || !$(id).dataset.held) step(); delete $(id).dataset.held; };
  $(id).onpointerdown = () => { stop(); const from = Date.now(); timer = setInterval(() => { if (Date.now() - from > 420) { $(id).dataset.held = 1; step(); } }, 85); };
  $(id).onpointerup = $(id).onpointerleave = $(id).onpointercancel = stop;
}
$("weight").onfocus = () => $("weight").select();
$("weight").oninput = () => { draft = true; const v = Core.parseWeight($("weight").value); if (v) { shownWeight = v; if (world) world.wheel(-(v - wheelFrom) * 10 * NOTCH); } };
$("weightForm").onsubmit = (e) => {
  e.preventDefault();
  $("weight").blur();
  const value = Core.parseWeight($("weight").value);
  if (!value) return say("لفي الدفة أو اكتبي وزنك الأول، رقم بس.");
  const save = async () => {
    await change((st) => { Core.setWeight(st, today(), value); });
    draft = false;
    home();
    buzz([20, 60, 30]);
    if (world) setTimeout(world.cheer, still ? 0 : 900);
    celebrate($("weightForm"));
    say(`سجلت ${value} كيلو. الرقم بيطلع وينزل بسبب المياه، فبنحكم بمتوسط الأسبوع.`);
  };
  const last = Core.lastWeight(state);
  if (last && Math.abs(value - last.value) > 3) say(`الرقم ${value} بعيد عن آخر وزن (${last.value}). هو صح؟`, [["أيوه صح", save], ["لا، هعدله", () => {}]]);
  else save();
};

// ---------- Food ----------
const FOODS = ["بيض", "عيش", "جبنة", "فول", "رز", "خضار", "فراخ", "لحمة", "سلطة", "مكسرات", "قهوة", "حلو"];
const plates = FOODS.map((name, i) => {
  const b = button("", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    buzz(12);
    b.setAttribute("aria-pressed", on);
    if (world) world.dish(i, on);
    renderPicked();
  });
  b.append(make("span", name));
  b.setAttribute("aria-pressed", "false");
  b.dataset.name = name;
  $("tray").append(b);
  return b;
});
const picked = () => plates.filter((p) => p.getAttribute("aria-pressed") === "true");
function renderPicked() { $("picked").textContent = picked().map((p) => p.dataset.name).join("، ") || (innerHeight > 700 ? "دوسي على الأطباق اللي كلتيها." : ""); }
function renderFoods(day) {
  renderPicked();
  $("foods").replaceChildren(...(state.foods[day] || []).map((text, i) => {
    const li = make("li"), del = button("امسحي", () => change((st) => { if (st.foods[day][i] === text) st.foods[day].splice(i, 1); }));
    del.setAttribute("aria-label", "امسحي: " + text);
    li.append(make("span", text), del);
    return li;
  }));
}
$("foodForm").onsubmit = async (e) => {
  e.preventDefault();
  $("food").blur();
  const text = [...picked().map((p) => p.dataset.name), $("food").value.trim()].filter(Boolean).join("، ");
  if (!text) return say("دوسي على طبق، أو اكتبي الأكل.");
  const alert = Core.warning(text);
  if (alert) return say(alert, [["فهمت", () => {}]]);
  if (world) world.serve();
  for (const p of plates) p.setAttribute("aria-pressed", "false");
  $("food").value = "";
  await change((st) => { const day = today(); (st.foods[day] = st.foods[day] || []).push(text); });
  buzz([20, 60, 30]);
  say("بالهنا والشفا. سجلتها.");
  setTimeout(() => { if (screen !== "food") return; home(); if (world) world.lantern(); }, still ? 0 : 1100);
};

// ---------- Journey ----------
const stops = Core.STAGES.map((s, i) => {
  const li = make("li"), b = button(s.title, () => { station = i; buzz(8); if (world) world.focus(i); render(); });
  li.append(b);
  $("stations").append(li);
  return li;
});
function renderJourney(day) {
  const stage = Core.stageOf(state), at = station === null ? stage : station, step = Core.STAGES[at];
  stops.forEach((li, i) => {
    li.className = i < stage ? "past" : i === stage ? "here" : "";
    li.firstChild.textContent = (i < stage ? "✓ " : i + 1 + ". ") + Core.STAGES[i].title;
    li.firstChild.setAttribute("aria-pressed", station === i);
  });
  $("stepTitle").textContent = step.title;
  $("stepText").textContent = state.med === "ok" ? step.text : "هنسجل بس، من غير أي تغيير في الأكل أو الصيام أو الحركة، لحد ما الدكتورة توافق.";
  show("doctorOk", state.med === "hold");
  show("week", at === stage); show("stepCount", at === stage);
  $("stepCount").textContent = `نورتي ${Core.daysKept(state, Core.plus(day, -6), day)} في آخر 7 أيام، والمركب محتاجة ${step.need} عشان توصل.`;
  $("week").replaceChildren(...Array.from({ length: 7 }, (_, n) => {
    const d = Core.plus(day, n - 6), kept = Core.daysKept(state, d, d), li = make("li", "", (kept === 1 ? "yes" : kept ? "half" : "") + (n === 6 ? " today" : ""));
    li.append(drawing("lantern", "0 0 40 66"), new Intl.DateTimeFormat("ar-EG", { weekday: "narrow" }).format(fromDay(d)));
    return li;
  }));
}
$("doctorOk").onclick = () => change((st) => { st.med = "ok"; st.stageStart = today(); });

// ---------- Letter ----------
function renderLetter() {
  const review = Core.latestReview(state), sealed = review && state.seen !== review.friday, move = Core.canMove(state);
  show("waiting", !review); show("envelope", sealed); show("letter", review && !sealed);
  if (world) world.letter(!!review);
  if (!review) return;
  $("reviewDate").textContent = longDate(fromDay(review.friday));
  $("reviewText").replaceChildren(...Core.reviewLines(review).map((line) => make("p", line)));
  show("nextStep", move);
  if (move) { $("nextTitle").textContent = Core.STAGES[state.stage + 1].title; $("nextText").textContent = Core.STAGES[state.stage + 1].text; }
}
$("envelope").onclick = () => {
  if ($("envelope").classList.contains("open")) return;
  buzz(25);
  $("envelope").classList.add("open");
  setTimeout(async () => {
    await change((st) => { const r = Core.latestReview(st); if (r) st.seen = r.friday; });
    $("envelope").classList.remove("open");
    replay($("letter"), "unfold");
  }, still ? 0 : 1100);
};
$("nextBtn").onclick = async () => {
  await change((st) => { if (Core.canMove(st)) { st.stage += 1; st.stageStart = today(); } });
  celebrate($("sheet"));
  go("journey");
  say("بدأنا محطة جديدة: " + Core.STAGES[state.stage].title);
};
$("shareBtn").onclick = async () => {
  const text = ["مراجعة الأسبوع", ...Core.reviewLines(Core.latestReview(state))].join("\n");
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); say("نسخت الجواب. الصقيه في الرسالة."); }
  } catch (err) {
    if (err.name !== "AbortError") say("ماقدرتش أبعته. جربي تاني.");
  }
};

// ---------- Everything on screen ----------
const SKY = { morning: ["#3fa9d0", "صباح الخير"], noon: ["#1487c9", "نهارك سعيد"], sunset: ["#3b2a78", "مساء الخير"], night: ["#090826", "مساء الخير"] };
let booted = false;
function render() {
  const now = new Date(), day = today(), last = Core.lastWeight(state), hour = now.getHours();
  const sky = hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 16 ? "noon" : hour >= 16 && hour < 19 ? "sunset" : "night";
  root.dataset.sky = sky;
  document.querySelector("meta[name=theme-color]").content = SKY[sky][0];

  const avg = Core.average(state, Core.plus(day, -6), day), value = avg || (last && last.value), left = value - state.goal;
  const goal = !value ? longDate(fromDay(day)) : left > 0.05 ? `فاضل ${left.toFixed(1)} كيلو لأول محطة` : "وصلتي أول محطة";
  const [title, sub] = { today: [SKY[sky][1], goal], weigh: ["وزنك النهاردة", "لفي الدفة لحد رقمك"], food: ["بساط الأكل", "كلتي إيه النهاردة؟"],
    journey: ["خريطة الرحلة", "حركي النيل بصباعك"], letter: ["جواب الأسبوع", ""], more: ["الإعدادات", ""] }[screen];
  $("title").textContent = title;
  $("sub").textContent = sub;
  show("nav", state.med); show("gear", state.med && screen === "today"); show("back", screen !== "today");
  for (const b of $("nav").children) b.toggleAttribute("aria-current", b.dataset.go === screen || (b.dataset.go === "today" && ["weigh", "more"].includes(screen)));
  const review = Core.latestReview(state);
  $("nav").lastElementChild.toggleAttribute("data-new", !!review && state.seen !== review.friday);
  show("tray", screen === "food"); show("stations", screen === "journey");

  renderToday(day);
  renderWeight(day, last);
  renderFoods(day);
  renderJourney(day);
  renderLetter();
  show("remindBtn", pushable() && !state.sub); show("testBtn", state.sub); show("pauseBtn", state.sub); show("installBtn", !installed());
  if (world) { world.mood(sky, !booted); world.progress(Core.stageOf(state), Core.progress(state, now), Core.litDays(state), !booted); }
  booted = true;
}

// ---------- The 3D world and touch ----------
function insets() {
  if (!world) return;
  const w = innerWidth, h = innerHeight, box = $("sheet").getBoundingClientRect(), beside = box.top < h * 0.2;
  const head = $("top").getBoundingClientRect().bottom + 6;
  return [beside ? w - box.width - 24 : w, h, head, beside ? 16 : h - box.top + 24];
}
let size = "";
function layout() {
  const at = insets();
  if (!at) return;
  const [w, h, top, bottom] = at;
  if (size !== w + "x" + h) { size = w + "x" + h; $("world").style.width = w + "px"; world.resize(w, h, top, bottom); }
  else world.inset(top, bottom);
}
function labels(place, arrived) {
  $("labels").style.opacity = Math.max(0, arrived * 4 - 3);
  if (place === "food") plates.forEach((b, i) => {
    const [[x, y], [x2, y2]] = world.dishAt(i), r = Math.abs(x2 - x), s = r * 2;
    b.style.width = s + "px"; b.style.height = Math.abs(y2 - y) + r + 10 + "px";
    b.style.transform = `translate(${x - r}px, ${y - r}px)`;
  });
  if (place === "journey") {
    const top = $("top").getBoundingClientRect().bottom, bottom = $("sheet").getBoundingClientRect().top - 40;
    stops.forEach((li, i) => {
      const b = li.firstChild, [x, y] = world.stopAt(i), half = b.offsetWidth / 2, seen = y > top - 4 && y < bottom;
      b.style.visibility = seen ? "" : "hidden";
      if (seen) b.style.transform = `translate(${Math.min(innerWidth - half * 2 - 8, Math.max(8, x - half))}px, ${y}px)`;
    });
  }
}
function touch() {
  const c = $("world"), points = new Map();
  let turn = 0, base = 0, last = null, moved = 0;
  const angle = (e) => { const [x, y] = world.wheelAt(); return Math.atan2(e.clientY - y, e.clientX - x); };
  c.onpointerdown = (e) => {
    if (points.size) return;
    points.set(e.pointerId, 1); try { c.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    last = e; moved = 0;
    if (document.activeElement) document.activeElement.blur();
    if (screen === "weigh") { turn = 0; base = currentWeight(); last = { clientX: e.clientX, clientY: e.clientY, a: angle(e) }; }
  };
  c.onpointermove = (e) => {
    if (!points.has(e.pointerId)) return;
    const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY, was = last.a;
    moved += Math.abs(dx) + Math.abs(dy);
    last = { clientX: e.clientX, clientY: e.clientY };
    if (screen === "weigh") {
      last.a = angle(e);
      turn += Math.atan2(Math.sin(last.a - was), Math.cos(last.a - was));
      const v = base + Math.round(turn / NOTCH) / 10;
      if (Math.abs(v - (shownWeight || 0)) > 0.04) setDraft(v);
    } else if (screen === "journey") world.pan(dy);
    else if (screen === "today") world.orbit(dx);
  };
  c.onpointerup = c.onpointercancel = (e) => {
    if (!points.delete(e.pointerId)) return;
    if (screen === "today") { world.orbitEnd(); if (moved < 10) { buzz(10); world.tap(e.clientX, e.clientY); } }
  };
  c.onwheel = (e) => { if (screen === "journey") world.pan(-e.deltaY * 0.4); };
  // Tilting the phone moves the camera a little. iPhones ask for permission first, so it stays off there.
  if (window.DeviceOrientationEvent && !DeviceOrientationEvent.requestPermission && !still)
    addEventListener("deviceorientation", (e) => { if (e.gamma !== null) world.tilt(Math.max(-1, Math.min(1, e.gamma / 28)), Math.max(-1, Math.min(1, (e.beta - 45) / 40))); });
}

// ---------- Reminders ----------
async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await (await fetch("key")).json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  const { id } = await post("subscribe", { endpoint: sub.endpoint });
  await change((st) => { st.sub = { id, endpoint: sub.endpoint }; });
}
async function enableReminders() {
  if (!pushable()) return say(apple ? "ثبتي التطبيق على الشاشة الرئيسية الأول، وافتحيه من هناك." : "المتصفح ده مش بيدعم التذكير. افتحي الرابط من Chrome.");
  if ((await Notification.requestPermission()) !== "granted") {
    render();
    return say("الموبايل مانع التذكير. من إعدادات الموبايل، افتحي التطبيقات ثم التطبيق ده أو Chrome، واسمحي بالإشعارات.");
  }
  try {
    await subscribe();
    if (world) world.lantern();
    say("التذكير اشتغل. تقدري تجربيه من الإعدادات.");
  } catch {
    say("ماقدرتش أشغل التذكير. اتأكدي من الإنترنت وجربي تاني.");
  }
}
/** The browser can drop or replace a subscription on its own; keep the server in step. */
async function checkReminders() {
  if (!state.sub || !("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub && sub.endpoint === state.sub.endpoint) return;
  if (Notification.permission === "granted") await subscribe();
  else await change((st) => { st.sub = null; });
}
$("remindBtn").onclick = enableReminders;
$("installBtn").onclick = install;
$("healthBtn").onclick = async () => { await change((st) => { st.med = null; }); home(); };
$("pauseBtn").onclick = async () => {
  try {
    await post("unsubscribe", { id: state.sub.id });
    await change((st) => { st.sub = null; });
    say("وقفت التذكير.");
  } catch { say("ماقدرتش أوقفه. اتأكدي من الإنترنت وجربي تاني."); }
};
$("testBtn").onclick = async () => {
  try { await post("test", { id: state.sub.id }); say("هيوصلك تذكير خلال ثواني."); }
  catch { say("التذكير ماوصلش. وقفيه وشغليه تاني."); }
};
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; if (state) render(); });
addEventListener("appinstalled", () => { installEvent = null; if (state) render(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && state) change(() => {}); });

(async () => {
  await Core.update((st) => { state = Core.ensureReviews(st, new Date()); });
  const wanted = new URLSearchParams(location.search).get("go");
  history.replaceState({ screen: "today" }, "", location.pathname);
  try { world = World.create($("world"), { still }); } catch (err) { console.error(err); root.classList.add("flat"); }
  render();
  if (world) {
    layout(); touch(); world.labels(labels);
    new ResizeObserver(layout).observe($("sheet"));
    addEventListener("resize", layout);
    if (wanted && wanted !== "today") go(wanted); else if (!still) world.intro();
  } else if (wanted) go(wanted);
  requestAnimationFrame(() => requestAnimationFrame(() => $("veil").classList.add("gone")));
  setTimeout(() => $("veil").classList.add("gone"), 1500);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator) {
    // Show a new version as soon as it is ready, not on the visit after.
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.go) go(e.data.go); });
    await navigator.serviceWorker.register("sw.js");
    await checkReminders();
  }
})().catch((err) => { console.error(err); $("veil").classList.add("gone"); });
