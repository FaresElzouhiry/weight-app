// Shared by the page, the service worker and the server: plan, dates, reviews, storage.
(function (g) {
  const DAY_STARTS_AT = 4; // before 4am still counts as the day before

  // Weekdays: Sunday=0 ... Friday=5, Saturday=6
  const SLOTS = [
    { kind: "weigh", at: 600, days: [6, 2, 4] },   // 10:00 Sat, Tue, Thu
    { kind: "lunch", at: 990 },                    // 16:30
    { kind: "review", at: 1080, days: [5] },       // 18:00 Fri
    { kind: "night", at: 1320 },                   // 22:00
  ];

  const STAGES = [
    { title: "التسجيل بس", need: 5,
      text: "مش هنغير أي حاجة في الأكل. اكتبي كل يوم سطر واحد عن اللي كلتيه." },
    { title: "كمية المكسرات", need: 5,
      text: "السوداني أو المكسرات في طبق صغير، قد كف الإيد المقفول، بدل الأكل من الكيس.",
      ask: "المكسرات النهاردة كانت في حدود الطبق الصغير، أو ماكلتيش منها؟" },
    { title: "مشي بعد الغدا", need: 5,
      text: "10 دقايق مشي براحة على أرض مستوية بعد الغدا، حتى لو جوه البيت. لو الركبة وجعتك، وقفي.",
      ask: "مشيتي 10 دقايق النهاردة؟" },
    { title: "تمارين الكرسي", need: 3,
      text: "3 أيام في الأسبوع: قومي واقعدي من كرسي عالي 8 مرات، وزقي الحيطة 8 مرات، دورتين. لو وجع الركبة زاد عن 4 من 10 أو فضل لتاني يوم، وقفي وقولي للدكتورة.",
      ask: "عملتي تمارين الكرسي النهاردة؟ 3 أيام في الأسبوع كفاية." },
    { title: "النوم", need: 5,
      text: "نامي 15 دقيقة بدري عن المعتاد، ومفيش قهوة بعد الساعة 2 الضهر.",
      ask: "امبارح نمتي بدري شوية عن المعتاد؟" },
    { title: "الزيت والدهون", need: 5,
      text: "البيض مسلوق أو بمعلقة زيت صغيرة، الفراخ من غير جلد، ونوع جبنة واحد في الفطار.",
      ask: "الزيت والدهون كانوا قليلين النهاردة؟" },
    { title: "طبق الغدا", need: 5,
      text: "نص الطبق خضار وسلطة، والبروتين موجود. الرز زي ما هو، بنفس الكمية.",
      ask: "نص طبق الغدا كان خضار وسلطة النهاردة؟" },
  ];
  const WALK = 2;

  // ---------- Dates ----------
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const shifted = (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - DAY_STARTS_AT, now.getMinutes());
  const dayOf = (now) => iso(shifted(now));
  const plus = (day, n) => { const [y, m, d] = day.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
  const weekday = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d).getDay(); };

  /** Reminder due exactly at this weekday and minute of the day (server side). */
  const slotAt = (wd, minute) => SLOTS.find((s) => s.at === minute && (!s.days || s.days.includes(wd)));

  /** Reminder that belongs to a push arriving now, allowing a late delivery. */
  function slotNow(now) {
    const minute = now.getHours() * 60 + now.getMinutes();
    return SLOTS.filter((s) => (!s.days || s.days.includes(now.getDay())) && minute >= s.at && minute - s.at < 125).pop();
  }

  function lastFriday(now) {
    const s = shifted(now), day = iso(s);
    const back = (s.getDay() + 2) % 7;
    return back === 0 && s.getHours() < 18 - DAY_STARTS_AT ? plus(day, -7) : plus(day, -back);
  }

  // ---------- Plan ----------
  const fresh = () => ({ med: null, start: null, goal: null, stage: 0, stageStart: null, weights: {}, foods: {}, done: {}, reviews: {}, sub: null, seen: null });
  const stageOf = (st) => (st.med === "ok" ? st.stage : 0);

  function parseWeight(text) {
    const t = String(text).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[٫،,]/g, ".").trim();
    const n = /^\d{2,3}(\.\d{1,2})?$/.test(t) ? Number(t) : 0;
    return n >= 40 && n <= 200 ? n : null;
  }

  /** The first weight sets the start, and the first goal at 5% below it. */
  function setWeight(st, day, value) {
    st.weights[day] = value;
    if (!st.start || Object.keys(st.weights).length === 1) {
      st.start = value;
      st.goal = Math.round(value * 0.95);
    }
  }

  function lastWeight(st) {
    const day = Object.keys(st.weights).sort().pop();
    return day ? { day, value: st.weights[day] } : null;
  }

  function average(st, from, to) {
    const v = Object.keys(st.weights).filter((d) => d >= from && d <= to).map((d) => st.weights[d]);
    return v.length >= 2 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  /** Days in the range on which the current step was kept. */
  function daysKept(st, from, to) {
    const stage = stageOf(st);
    const start = st.stageStart && st.stageStart > from ? st.stageStart : from;
    const inside = (d) => d >= start && d <= to;
    if (stage === 0) return Object.keys(st.foods).filter((d) => inside(d) && st.foods[d].length).length;
    return Object.keys(st.done).filter((d) => inside(d) && st.done[d].stage === stage)
      .reduce((sum, d) => sum + ({ yes: 1, half: 0.5 }[st.done[d].a] || 0), 0);
  }

  function makeReview(st, friday) {
    const avg = average(st, plus(friday, -6), friday);
    const before = average(st, plus(friday, -13), plus(friday, -7));
    const stage = stageOf(st), need = STAGES[stage].need;
    // The Friday night answer comes after the review, so it belongs to the next one.
    const done = daysKept(st, plus(friday, -7), plus(friday, -1));
    const r = { friday, stage, avg, diff: avg && before ? avg - before : null, done, need, kept: done >= need, notes: [] };

    const past = [1, 2, 3].map((n) => st.reviews[plus(friday, -7 * n)]);
    if (r.diff !== null && r.diff < -1 && past[0] && past[0].diff !== null && past[0].diff < -1)
      r.notes.push("النزول أسرع من كيلو في الأسبوع لأسبوعين. كلمي الدكتورة، وماتقلليش الأكل أكتر.");
    if (r.kept && avg && past.every((p) => p && p.kept && p.avg) && avg > past[2].avg - 0.3)
      r.notes.push("4 أسابيع التزام كويس والوزن مانزلش. اسألي الدكتورة عن تحليل الغدة (TSH) والسكر التراكمي والأدوية.");
    const atGoal = avg !== null && st.goal !== null && avg <= st.goal;
    if (atGoal) r.notes.push(`وصلتي أول محطة (${st.goal} كيلو). نثبت على نفس النظام أسبوعين قبل ما نكمل.`);
    if (st.med !== "ok") r.notes.push("هنفضل على التسجيل بس لحد ما الدكتورة توافق على أي تغيير.");
    else if (!r.kept) r.notes.push("نفضل على نفس الخطوة أسبوع كمان. مفيش مشكلة خالص.");
    r.move = r.kept && !atGoal && st.med === "ok" && stage < STAGES.length - 1;
    return r;
  }

  /** Fill in every Friday review that is due for the current step. */
  function ensureReviews(st, now) {
    if (!st.med || !st.stageStart) return st;
    const last = lastFriday(now);
    let friday = plus(st.stageStart, ((5 - weekday(st.stageStart) + 7) % 7) || 7);
    for (; friday <= last; friday = plus(friday, 7))
      if (!st.reviews[friday]) st.reviews[friday] = makeReview(st, friday);
    return st;
  }

  const latestReview = (st) => st.reviews[Object.keys(st.reviews).sort().pop()] || null;
  const canMove = (st) => { const r = latestReview(st); return !!(r && r.move && st.med === "ok" && r.stage === st.stage); };

  function reviewLines(r) {
    const lines = [];
    if (r.avg === null) lines.push("الوزن: محتاجين قراءتين على الأقل في الأسبوع عشان نحسب المتوسط.");
    else if (r.diff === null) lines.push(`متوسط الوزن: ${r.avg.toFixed(1)} كيلو. المقارنة محتاجة أسبوعين ورا بعض.`);
    else {
      const d = Math.abs(r.diff).toFixed(1);
      lines.push(`متوسط الوزن: ${r.avg.toFixed(1)} كيلو، ` +
        (Math.abs(r.diff) < 0.2 ? "ثابت تقريباً" : r.diff < 0 ? `أقل بـ ${d} كيلو` : `أعلى بـ ${d} كيلو`) + " عن الأسبوع اللي قبله.");
    }
    lines.push(`خطوة "${STAGES[r.stage].title}": عدد الأيام ${r.done}، والمطلوب ${r.need}.`);
    return lines.concat(r.notes);
  }

  /** The one thing to show her now. Everything else can wait. */
  function nextTask(st, now) {
    const day = dayOf(now), late = now.getHours() < DAY_STARTS_AT, hour = late ? 24 : now.getHours(), stage = stageOf(st);
    const review = latestReview(st), answer = st.done[day];
    if (review && st.seen !== review.friday) return "review";
    if (!st.weights[day] && hour < 14 && (!lastWeight(st) || SLOTS[0].days.includes(weekday(day)))) return "weigh";
    if (!(st.foods[day] || []).length && hour >= 12) return "food";
    if (STAGES[stage].ask && hour >= 20 && !(answer && answer.stage === stage)) return "night";
    return "done";
  }

  /** How far the boat has sailed towards the station of the current step, 0 to 1. */
  function progress(st, now) {
    if (canMove(st)) return 1;
    const day = dayOf(now);
    return Math.min(1, daysKept(st, plus(day, -6), day) / STAGES[stageOf(st)].need);
  }

  /** Every day with something kept, since the first one. They stay lit on the river. */
  const litDays = (st) => new Set([...Object.keys(st.foods).filter((d) => st.foods[d].length),
    ...Object.keys(st.done).filter((d) => st.done[d].a !== "no")]).size;

  // ---------- Safety ----------
  function warning(text) {
    const t = text.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
    if (/صدري|اغماء|اغمي عليا|مش قادره اتنفس|نفسي مقطوع|ضيق نفس/.test(t))
      return "لو عندك دلوقتي ألم في الصدر أو ضيق نفس أو إغماء، كلموا الإسعاف 123 حالاً.";
    if (/رعشه|زغلله|عرق ساقع|هبوط|دوخه|دايخه/.test(t))
      return "اقعدي وارتاحي. لو بتاخدي دوا سكر أو حاسة بهبوط، خدي عصير أو سكر دلوقتي، وقيسي السكر لو عندك جهاز، وكلمي الدكتورة. لو ماتحسنتيش في 15 دقيقة أو حاسة إنك هتغيبي عن الوعي، كلموا الإسعاف 123.";
    return null;
  }

  // ---------- Notifications ----------
  function notice(st, now) {
    const slot = slotNow(now), day = dayOf(now), stage = STAGES[stageOf(st)];
    const base = { tag: slot ? slot.kind : "test", go: { weigh: "weigh", lunch: "food", review: "letter" }[slot && slot.kind] || "today", day, stage: stageOf(st), actions: [] };
    if (!slot) return { ...base, title: "التذكير شغال", body: "كل حاجة تمام. هفكرك في المواعيد." };
    if (slot.kind === "weigh") return { ...base, title: "صباح الخير", body: "لو لسه مافطرتيش، اوزني نفسك وسجلي الرقم." };
    if (slot.kind === "review") return { ...base, title: "مراجعة الأسبوع جاهزة", body: "دوسي هنا وشوفي الأسبوع مشي إزاي." };
    if (slot.kind === "lunch") return { ...base, title: "كلتي إيه النهاردة؟",
      body: "سطر واحد كفاية، ومعاه الزيت أو المكسرات لو فيه." + (stageOf(st) >= WALK ? " ولو خلصتي الغدا، ده وقت الـ 10 دقايق مشي." : "") };
    if (stage.ask) return { ...base, title: stage.title, body: stage.ask,
      actions: [{ action: "yes", title: "أيوه" }, { action: "no", title: "لا" }] };
    return { ...base, title: "تصبحي على خير",
      body: (st.foods[day] || []).length ? "سجلتي أكلك النهاردة، برافو." : "لسه ماسجلتيش أكل النهاردة. سطر واحد وخلاص." };
  }

  // ---------- Storage: one record, changed inside one transaction ----------
  function open() {
    return new Promise((ok, no) => {
      const r = indexedDB.open("weight", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  }
  async function update(change) {
    const db = await open();
    return new Promise((ok, no) => {
      const tx = db.transaction("kv", "readwrite"), store = tx.objectStore("kv"), r = store.get("state");
      let st;
      r.onsuccess = () => { st = { ...fresh(), ...r.result }; change(st); store.put(st, "state"); };
      tx.oncomplete = () => { db.close(); ok(st); };
      tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
    });
  }

  g.Core = { STAGES, setWeight, average, dayOf, plus, slotAt, slotNow, lastFriday, fresh, stageOf, parseWeight, lastWeight,
    daysKept, nextTask, progress, litDays, ensureReviews, latestReview, canMove, reviewLines, warning, notice, update };
})(globalThis);
