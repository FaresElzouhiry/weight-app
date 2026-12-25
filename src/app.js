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
const SKY = { morning: ["#8ecfdc", "صباح الخير"], noon: ["#58b8d6", "نهارك سعيد"], night: ["#1b1740", "مساء الخير"] };

/** The sky follows the clock; the boat moves from the start weight to the first goal. */
function renderRiver(day) {
  const hour = new Date().getHours(), sky = hour >= 4 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "noon" : "night";
  document.documentElement.dataset.sky = sky;
  document.querySelector("meta[name=theme-color]").content = SKY[sky][0];
  $("greeting").textContent = SKY[sky][1];
  for (const label of document.querySelectorAll(".route span")) label.hidden = !state.start;
  $("routeStart").textContent = state.start;
  $("routeGoal").textContent = state.goal;

  const avg = Core.average(state, Core.plus(day, -6), day), last = Core.lastWeight(state);
  const value = avg || (last && last.value);
  show("now", value);
  $("nowValue").textContent = value ? value.toFixed(1) : "";
  const left = value - state.goal;
  $("nowNote").textContent = !value ? "" : (avg ? "متوسط آخر 7 أيام. " : "") +
    (left > 0.05 ? `فاضل ${left.toFixed(1)} لأول محطة` : "وصلتي أول محطة");
  const way = value ? Math.max(0, Math.min(1, (state.start - value) / (state.start - state.goal))) : 0;
  $("sailing").style.transform = `translate(${322 - way * 244}px, 160px)`;
}

function renderWeek(day) {
  $("week").replaceChildren(...[-6, -5, -4, -3, -2, -1, 0].map((n) => {
    const d = Core.plus(day, n), li = document.createElement("li"), dot = document.createElement("i");
    const kept = Core.daysKept(state, d, d);
    li.className = (kept === 1 ? "yes" : kept ? "half" : "") + (n ? "" : " today");
    dot.textContent = kept === 1 ? "✓" : "";
    li.append(dot, new Intl.DateTimeFormat("ar-EG", { weekday: "narrow" }).format(fromDay(d)));
    return li;
  }));
}

function render() {
  const day = Core.dayOf(new Date()), stage = Core.stageOf(state), step = Core.STAGES[stage];
  $("today").textContent = longDate(fromDay(day));
  renderRiver(day);
  show("setup", !state.med);
  show("daily", state.med);
  show("install", state.med && installEvent);
  // The GitHub Pages copy has no server, so it cannot send reminders.
  show("remind", state.med && !state.sub && !("noReminders" in document.documentElement.dataset));
  show("testBtn", state.sub);
  show("pauseBtn", state.sub);
  if (!state.med) return;

  show("night", step.ask);
  $("nightAsk").textContent = step.ask || "";
  const answer = state.done[day] && state.done[day].stage === stage ? state.done[day].a : null;
  for (const b of $("nightBtns").children) b.setAttribute("aria-pressed", b.dataset.a === answer);

  const last = Core.lastWeight(state);
  $("lastWeight").textContent = last ? `آخر وزن: ${last.value} كيلو، ${longDate(fromDay(last.day))}`
    : "الصبح بعد الحمام وقبل الفطار، 3 مرات في الأسبوع.";

  $("foods").replaceChildren(...(state.foods[day] || []).map((text, i) => {
    const li = document.createElement("li"), span = document.createElement("span"), del = document.createElement("button");
    span.textContent = text;
    del.type = "button";
    del.textContent = "امسحي";
    del.setAttribute("aria-label", "امسحي: " + text);
    del.onclick = () => change((st) => { if (st.foods[day][i] === text) st.foods[day].splice(i, 1); });
    li.append(span, del);
    return li;
  }));

  $("weight").placeholder = last ? last.value : "";
  show("up", last);
  show("down", last);
  renderWeek(day);
  $("stepNumber").textContent = `الخطوة ${stage + 1} من ${Core.STAGES.length}`;
  $("stepTitle").textContent = step.title;
  $("stepText").textContent = state.med === "ok" ? step.text
    : "هنسجل بس، من غير أي تغيير في الأكل أو الصيام أو الحركة، لحد ما الدكتورة توافق.";
  $("stepCount").textContent = `الالتزام في آخر 7 أيام: ${Core.daysKept(state, Core.plus(day, -6), day)}، والمطلوب ${step.need}.`;
  show("doctorOk", state.med === "hold");

  const review = Core.latestReview(state), move = Core.canMove(state);
  show("review", review);
  if (review) {
    $("reviewDate").textContent = longDate(fromDay(review.friday));
    $("reviewText").replaceChildren(...Core.reviewLines(review).map((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    }));
    show("nextStep", move);
    if (move) {
      $("nextTitle").textContent = Core.STAGES[state.stage + 1].title;
      $("nextText").textContent = Core.STAGES[state.stage + 1].text;
    }
  }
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
  say({ yes: "برافو عليكي.", half: "كويس، نص خطوة أحسن من مفيش.", no: "ولا يهمك، بكرة يوم جديد." }[b.dataset.a]);
};

for (const [id, by] of [["up", 0.1], ["down", -0.1]]) $(id).onclick = () => {
  const now = Core.parseWeight($("weight").value) || Number($("weight").placeholder);
  $("weight").value = (now + by).toFixed(1);
};

$("weightForm").onsubmit = (e) => {
  e.preventDefault();
  const value = Core.parseWeight($("weight").value);
  if (!value) return say("اكتبي وزنك الأول، رقم بس.");
  const save = async () => {
    await change((st) => { Core.setWeight(st, Core.dayOf(new Date()), value); });
    $("weight").value = "";
    say(`سجلت ${value} كيلو. الرقم بيطلع وينزل بسبب المياه، فبنحكم بمتوسط الأسبوع.`);
  };
  const last = Core.lastWeight(state);
  if (last && Math.abs(value - last.value) > 3)
    say(`الرقم ${value} بعيد عن آخر وزن (${last.value}). هو صح؟`, [["أيوه صح", save], ["لا، هكتبه تاني", () => $("weight").select()]]);
  else save();
};

$("foodForm").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("food").value.trim();
  if (!text) return say("اكتبي سطر واحد عن الأكل.");
  const alert = Core.warning(text);
  if (alert) return say(alert, [["فهمت", () => {}]]);
  await change((st) => { const day = Core.dayOf(new Date()); (st.foods[day] = st.foods[day] || []).push(text); });
  $("food").value = "";
  say("سجلتها. شكراً.");
};

$("nextBtn").onclick = async () => {
  await change((st) => { if (Core.canMove(st)) { st.stage += 1; st.stageStart = Core.dayOf(new Date()); } });
  say("بدأنا خطوة جديدة: " + Core.STAGES[state.stage].title);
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
    await navigator.serviceWorker.register("sw.js");
    await checkReminders();
  }
})().catch((err) => console.error(err));
