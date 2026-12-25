const $ = (id) => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on; };
const longDate = (d) => new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(d);
const fromDay = (day) => new Date(day + "T12:00");
let state, installEvent, noticeTimer;

function say(text, buttons = []) {
  const box = $("notice");
  clearTimeout(noticeTimer);
  box.querySelector("p").textContent = text;
  box.querySelector(".row").replaceChildren(...buttons.map(([label, run]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = () => { box.hidden = true; run(); };
    return b;
  }));
  box.hidden = false;
  if (!buttons.length) noticeTimer = setTimeout(() => { box.hidden = true; }, 6000);
}

async function change(fn) {
  state = await Core.update((st) => { fn(st); Core.ensureReviews(st, new Date()); });
  render();
}

// ---------- Screen ----------
const SKY = { morning: ["#7fcbdc", "صباح الخير"], noon: ["#43b1d6", "نهارك سعيد"], sunset: ["#54307f", "مساء الخير"], night: ["#17133a", "مساء الخير"] };
const FOODS = [["egg", "بيض"], ["bread", "عيش"], ["cheese", "جبنة"], ["beans", "فول"], ["rice", "رز"], ["veg", "خضار"],
  ["chicken", "فراخ"], ["meat", "لحمة"], ["salad", "سلطة"], ["nuts", "مكسرات"], ["coffee", "قهوة"], ["sweet", "حلو"]];

function make(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function drawing(id, viewBox) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), use = document.createElementNS(NS, "use");
  if (viewBox) svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + id);
  svg.append(use);
  return svg;
}

/** The sky follows the clock; the boat moves from the start weight to the first goal. */
function renderRiver(day, last) {
  const hour = new Date().getHours(), sky = hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 16 ? "noon" : hour >= 16 && hour < 19 ? "sunset" : "night";
  document.documentElement.dataset.sky = sky;
  document.querySelector("meta[name=theme-color]").content = SKY[sky][0];
  $("greeting").textContent = SKY[sky][1];
  for (const label of document.querySelectorAll(".route span")) label.hidden = !state.start;
  $("routeStart").textContent = state.start;
  $("routeGoal").textContent = state.goal;

  const avg = Core.average(state, Core.plus(day, -6), day), value = avg || (last && last.value), left = value - state.goal;
  $("nowNote").textContent = !value ? "" :
    (left > 0.05 ? `فاضل ${left.toFixed(1)} كيلو لأول محطة` : "وصلتي أول محطة");
  const way = value ? Math.max(0, Math.min(1, (state.start - value) / (state.start - state.goal))) : 0;
  $("sailing").style.transform = `translate(${306 - way * 206}px, 232px)`;
}

/** Lotus petals fly out of the thing that was just completed. */
function celebrate(el) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = el.getBoundingClientRect(), colors = ["#f3a9b5", "#fffaf3", "#ffd95e", "#e8557f"];
  for (let i = 0; i < 26; i++) {
    const petal = make("i", "", "petal"), side = (Math.random() - 0.5) * 340, up = 120 + Math.random() * 220;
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
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

// ---------- Weight ruler ----------
const TICK = 14; // pixels for 100 grams
let draft = false, rulerFrom = 0;

function placeRuler(value) {
  $("ticks").style.transform = `translateX(${-((value - rulerFrom) * 10 + 0.5) * TICK}px)`;
}
function setDraft(value) {
  const v = Math.min(rulerFrom + 10, Math.max(rulerFrom, value));
  draft = true;
  if ($("weight").value !== v.toFixed(1)) buzz(6);
  $("weight").value = v.toFixed(1);
  placeRuler(v);
}
function renderRuler(last) {
  for (const id of ["ruler", "up", "down"]) show(id, last);
  if (!last || draft) return;
  $("weight").value = last.value.toFixed(1);
  const from = Math.round(last.value) - 5;
  if (from !== rulerFrom) {
    rulerFrom = from;
    $("ticks").replaceChildren(...Array.from({ length: 101 }, (_, n) => {
      const tick = make("i", "", n % 10 === 0 ? "kilo" : n % 5 === 0 ? "half" : "");
      if (n % 10 === 0) tick.append(make("b", String(from + n / 10)));
      return tick;
    }));
  }
  placeRuler(last.value);
}

function renderWeek(day) {
  const drops = [10, 20, 27, 29, 27, 20, 10];
  $("week").replaceChildren(...drops.map((drop, n) => {
    const d = Core.plus(day, n - 6), kept = Core.daysKept(state, d, d);
    const li = make("li", "", (kept === 1 ? "yes" : kept ? "half" : "") + (n === 6 ? " today" : ""));
    li.style.setProperty("--drop", drop + "px");
    li.append(drawing("lantern"), new Intl.DateTimeFormat("ar-EG", { weekday: "narrow" }).format(fromDay(d)));
    return li;
  }));
}

function renderMap(stage) {
  $("sailed").setAttribute("stroke-dasharray", `${stage} 9`);
  $("sailed").style.setProperty("--way", stage);
  $("sailed").style.display = stage ? "" : "none";
  $("stations").replaceChildren(...Core.STAGES.map((s, n) => {
    const li = make("li", "", n < stage ? "past" : n === stage ? "here" : ""), dot = make("i");
    li.style.setProperty("--i", n);
    if (n === stage) { dot.append(drawing("boat", "-52 -112 104 132")); li.setAttribute("aria-current", "step"); }
    else dot.textContent = n < stage ? "✓" : n + 1;
    li.append(dot, make("span", s.title));
    return li;
  }));
}

function render() {
  const day = Core.dayOf(new Date()), stage = Core.stageOf(state), step = Core.STAGES[stage], last = Core.lastWeight(state);
  $("today").textContent = longDate(fromDay(day));
  renderRiver(day, last);
  show("setup", !state.med);
  for (const id of ["weightForm", "daily", "more"]) show(id, state.med);
  show("install", state.med && installEvent);
  // The GitHub Pages copy has no server, so it cannot send reminders.
  show("remind", state.med && !state.sub && !("noReminders" in document.documentElement.dataset));
  show("testBtn", state.sub);
  show("pauseBtn", state.sub);
  if (!state.med) return;

  renderRuler(last);
  $("lastWeight").textContent = last ? `آخر وزن: ${last.value} كيلو، ${longDate(fromDay(last.day))}`
    : "الصبح بعد الحمام وقبل الفطار، 3 مرات في الأسبوع.";

  $("nightAsk").textContent = step.ask || "كل يوم تسجلي فيه أكلك، فانوس بينور.";
  show("nightBtns", step.ask);
  const answer = state.done[day] && state.done[day].stage === stage ? state.done[day].a : null;
  for (const b of $("nightBtns").children) b.setAttribute("aria-pressed", b.dataset.a === answer);
  renderWeek(day);
  $("stepCount").textContent = `نورتي ${Core.daysKept(state, Core.plus(day, -6), day)} في آخر 7 أيام، والمطلوب ${step.need}.`;

  $("foods").replaceChildren(...(state.foods[day] || []).map((text, i) => {
    const li = make("li"), del = make("button", "امسحي");
    del.type = "button";
    del.setAttribute("aria-label", "امسحي: " + text);
    del.onclick = () => change((st) => { if (st.foods[day][i] === text) st.foods[day].splice(i, 1); });
    li.append(make("span", text), del);
    return li;
  }));

  $("stepTitle").textContent = `المحطة ${stage + 1}: ${step.title}`;
  $("stepText").textContent = state.med === "ok" ? step.text
    : "هنسجل بس، من غير أي تغيير في الأكل أو الصيام أو الحركة، لحد ما الدكتورة توافق.";
  show("doctorOk", state.med === "hold");
  renderMap(stage);

  const review = Core.latestReview(state), move = Core.canMove(state);
  show("review", review);
  if (!review) return;
  $("reviewDate").textContent = longDate(fromDay(review.friday));
  $("reviewText").replaceChildren(...Core.reviewLines(review).map((line) => make("p", line)));
  show("nextStep", move);
  if (move) {
    $("nextTitle").textContent = Core.STAGES[state.stage + 1].title;
    $("nextText").textContent = Core.STAGES[state.stage + 1].text;
  }
}

for (const [id, name] of FOODS) {
  const plate = make("button"), dish = make("span");
  plate.type = "button";
  plate.dataset.name = name;
  plate.setAttribute("aria-pressed", "false");
  plate.onclick = () => { buzz(12); plate.setAttribute("aria-pressed", plate.getAttribute("aria-pressed") !== "true"); };
  dish.append(drawing(id));
  plate.append(dish, name);
  $("tray").append(plate);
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
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return say("المتصفح ده مش بيدعم التذكير. افتحي الرابط من Chrome.");
  if ((await Notification.requestPermission()) !== "granted")
    return say("الموبايل مانع التذكير. من إعدادات الموبايل، افتحي التطبيقات ثم التطبيق ده أو Chrome، واسمحي بالإشعارات.");
  $("remindBtn").disabled = true;
  try {
    await subscribe();
    say("التذكير اشتغل. جربيه من الزرار اللي تحت.");
  } catch {
    say("ماقدرتش أشغل التذكير. اتأكدي من الإنترنت وجربي تاني.");
  }
  $("remindBtn").disabled = false;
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

// ---------- Actions ----------
for (const b of document.querySelectorAll("[data-med]")) b.onclick = () => change((st) => {
  st.med = b.dataset.med;
  st.stageStart = st.stageStart || Core.dayOf(new Date());
});
$("doctorOk").onclick = () => change((st) => { st.med = "ok"; st.stageStart = Core.dayOf(new Date()); });
$("healthBtn").onclick = () => { change((st) => { st.med = null; }); scrollTo(0, 0); };

for (const b of $("nightBtns").children) b.onclick = async () => {
  await change((st) => { st.done[Core.dayOf(new Date())] = { a: b.dataset.a, stage: Core.stageOf(st) }; });
  if (b.dataset.a === "yes") celebrate(document.querySelector("#week .today svg"));
  say({ yes: "برافو عليكي.", half: "كويس، نص خطوة أحسن من مفيش.", no: "ولا يهمك، بكرة يوم جديد." }[b.dataset.a]);
};

for (const [id, by] of [["up", 0.1], ["down", -0.1]]) $(id).onclick = () =>
  setDraft((Core.parseWeight($("weight").value) || Core.lastWeight(state).value) + by);
$("weight").oninput = () => {
  draft = true;
  const value = Core.parseWeight($("weight").value);
  if (value && value >= rulerFrom && value <= rulerFrom + 10) placeRuler(value);
};
let grip = null;
$("ruler").onpointerdown = (e) => {
  grip = { x: e.clientX, value: Core.parseWeight($("weight").value) || Core.lastWeight(state).value };
  $("ruler").setPointerCapture(e.pointerId);
};
$("ruler").onpointermove = (e) => { if (grip) setDraft(grip.value - (e.clientX - grip.x) / TICK / 10); };
$("ruler").onpointerup = $("ruler").onpointercancel = () => { grip = null; };

$("weightForm").onsubmit = (e) => {
  e.preventDefault();
  const value = Core.parseWeight($("weight").value);
  if (!value) return say("اكتبي وزنك الأول، رقم بس.");
  const save = async () => {
    draft = false;
    await change((st) => { Core.setWeight(st, Core.dayOf(new Date()), value); });
    scrollTo({ top: 0, behavior: "smooth" });
    celebrate($("weight"));
    say(`سجلت ${value} كيلو. الرقم بيطلع وينزل بسبب المياه، فبنحكم بمتوسط الأسبوع.`);
  };
  const last = Core.lastWeight(state);
  if (last && Math.abs(value - last.value) > 3)
    say(`الرقم ${value} بعيد عن آخر وزن (${last.value}). هو صح؟`, [["أيوه صح", save], ["لا، هكتبه تاني", () => $("weight").select()]]);
  else save();
};

$("foodForm").onsubmit = async (e) => {
  e.preventDefault();
  const plates = [...$("tray").children].filter((p) => p.getAttribute("aria-pressed") === "true");
  const text = [...plates.map((p) => p.dataset.name), $("food").value.trim()].filter(Boolean).join("، ");
  if (!text) return say("دوسي على طبق من الصينية، أو اكتبي الأكل.");
  const alert = Core.warning(text);
  if (alert) return say(alert, [["فهمت", () => {}]]);
  await change((st) => { const day = Core.dayOf(new Date()); (st.foods[day] = st.foods[day] || []).push(text); });
  $("food").value = "";
  for (const p of plates) p.setAttribute("aria-pressed", "false");
  celebrate($("tray"));
  say("سجلتها. شكراً.");
};

$("nextBtn").onclick = async () => {
  await change((st) => { if (Core.canMove(st)) { st.stage += 1; st.stageStart = Core.dayOf(new Date()); } });
  $("step").scrollIntoView({ behavior: "smooth" });
  celebrate(document.querySelector("#stations .here svg"));
  say("بدأنا محطة جديدة: " + Core.STAGES[state.stage].title);
};
$("shareBtn").onclick = async () => {
  const text = ["مراجعة الأسبوع", ...Core.reviewLines(Core.latestReview(state))].join("\n");
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); say("نسخت المراجعة. الصقيها في الرسالة."); }
  } catch (err) {
    if (err.name !== "AbortError") say("ماقدرتش أبعتها. جربي تاني.");
  }
};
$("remindBtn").onclick = enableReminders;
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
$("installBtn").onclick = async () => { const e = installEvent; installEvent = null; await e.prompt(); render(); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; if (state) render(); });
addEventListener("appinstalled", () => { installEvent = null; if (state) render(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && state) change(() => {}); });

(async () => {
  await change(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator) {
    // Show a new version as soon as it is ready, not on the visit after.
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    await navigator.serviceWorker.register("sw.js");
    await checkReminders();
  }
})().catch((err) => console.error(err));
