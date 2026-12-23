// The academy registration form, shown one small step at a time.
import { esc, money } from "./core.js";
const $ = (s) => document.querySelector(s);

// "Mondays • 9am–12pm or 5pm–8pm" offers a choice; "8am–12pm & 1pm–4pm" is one class day.
export function classTimes(schedule = "") {
  if (!/\bor\b/i.test(schedule)) return [];
  const found =
    schedule.match(
      /\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)/gi,
    ) || [];
  const times = [
    ...new Set(found.map((t) => t.replace(/\s+/g, "").replace(/[-–—]/, "–"))),
  ];
  return times.length > 1 ? times : [];
}
export function chosenSchedule(schedule = "", time = "") {
  if (!time) return schedule;
  const days = schedule.includes("•") ? schedule.split("•")[0].trim() : "";
  return days ? `${days} • ${time}` : time;
}

export function initRegistration({ courses, settings }) {
  const form = $("#registrationForm");
  if (!form) return;
  const steps = [...form.querySelectorAll("[data-reg-step]")];
  const last = steps.length - 1;
  const progress = form.querySelectorAll(".reg-progress li");
  const course = () => courses.find((c) => c.id === $("#courseSelect").value);
  const value = (name) => String(new FormData(form).get(name) || "").trim();
  let current = 0,
    checking = false;
  form.noValidate = true;

  // Payment choices are built by the shared payment code; place them in their steps.
  const payment = form.querySelector(".bp-payment-fields");
  $("#regPayment").append(payment);
  const consent = document.createElement("div");
  consent.className = "bp-payment-fields reg-consent";
  consent.append(...payment.querySelectorAll(".bp-consent, .bp-small"));
  $("#regConsent").append(consent);

  function price(c = course()) {
    return c?.data.kit_price && $("#kitOption").checked
      ? c.data.kit_price
      : c?.data.price;
  }
  function summary() {
    const c = course();
    const times = classTimes(c?.data.schedule);
    $("#summaryCourse").textContent = c?.title || "Not selected";
    $("#summaryPrice").textContent = c ? money(price(c)) : "Not selected";
    $("#summaryTime").textContent = !c
      ? "Not selected"
      : times.length && !value("classTime")
        ? "Choose a time"
        : chosenSchedule(c.data.schedule, value("classTime")) || "Ask us";
  }
  function courseChanged() {
    const c = course();
    const times = classTimes(c?.data.schedule);
    clearErrors(steps[0]);
    $("#kitOption").checked = false;
    $("#courseDetails").hidden = !c;
    $("#courseDetails").innerHTML = c
      ? `<strong>${esc(c.title)}</strong>${c.data.description ? `<p>${esc(c.data.description)}</p>` : ""}<dl>${[
          ["Class days and times", c.data.schedule],
          ["Starts", c.data.start],
          ["Course fee", money(c.data.price)],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
          .join("")}</dl>`
      : "";
    $("#timeQuestion").hidden = !times.length;
    $("#scheduleOptions").innerHTML = times
      .map(
        (t) =>
          `<label class="radio-card"><input type="radio" name="classTime" value="${esc(t)}" required> ${esc(t)}</label>`,
      )
      .join("");
    $("#approachQuestion").hidden = !c?.data.flexible;
    form.querySelectorAll('[name="approach"]').forEach((x) => {
      x.checked = false;
      x.disabled = !c?.data.flexible;
      x.required = !!c?.data.flexible;
    });
    $("#kitOptionContainer").hidden = !c?.data.kit_price;
    $("#kitOptionText").textContent = c?.data.kit_price
      ? `Yes, include the training kit. The course with the kit is ${money(c.data.kit_price)} instead of ${money(c.data.price)}.`
      : "";
    summary();
  }

  function clearErrors(root) {
    root.querySelectorAll(".reg-error").forEach((e) => e.remove());
    root.querySelectorAll("[aria-invalid]").forEach((e) => {
      e.removeAttribute("aria-invalid");
      e.removeAttribute("aria-describedby");
    });
  }
  function problem(el) {
    if (el.disabled || !el.willValidate) return "";
    const blank =
      el.type === "checkbox" || el.type === "radio"
        ? el.validity.valueMissing
        : el.required && !el.value.trim();
    if (blank) return el.dataset.missing || "Please choose one to continue.";
    if (
      el.id === "email" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())
    )
      return "That email does not look right. It should look like name@gmail.com.";
    if (el.id === "phone" && el.value.replace(/\D/g, "").length < 7)
      return "That number looks too short. Example: 876-555-1234.";
    return el.validity.valid ? "" : el.validationMessage;
  }
  function validate(index) {
    const step = steps[index],
      seen = new Set();
    let first = null;
    clearErrors(step);
    for (const el of step.querySelectorAll("input, select, textarea")) {
      if (el.name && seen.has(el.name)) continue;
      seen.add(el.name);
      const message = problem(el);
      if (!message) continue;
      const note = document.createElement("p");
      note.className = "reg-error";
      note.id = "reg-error-" + (el.id || el.name || "consent");
      note.textContent = message;
      el.setAttribute("aria-invalid", "true");
      el.setAttribute("aria-describedby", note.id);
      if (el.type === "radio") el.closest(".radio-grid").after(note);
      else if (el.type === "checkbox") el.closest("label").after(note);
      else el.after(note);
      first ||= el;
    }
    return first;
  }

  function review() {
    const c = course();
    const paid = form.querySelector('[name="bp_payment"]:checked');
    const rows = [
      [0, "Course", c?.title],
      [0, "Class time", chosenSchedule(c?.data.schedule, value("classTime"))],
      [0, "How you will study", value("approach")],
      [0, "Training kit", c?.data.kit_price && (value("kitOption") || "No")],
      [1, "Name", `${value("firstName")} ${value("lastName")}`],
      [1, "Phone", value("phone")],
      [1, "Email", value("email")],
      [
        2,
        "Address",
        ["street1", "street2", "city", "state", "zip"]
          .map(value)
          .filter(Boolean)
          .join(", "),
      ],
      [2, "TRN", value("trn")],
      [3, "Paying by", paid?.dataset.label],
      [3, "Payment reference", value("bp_reference")],
      [3, "Your note", value("notes")],
    ].filter(([, , v]) => v);
    $("#regReview").innerHTML = ["Course", "About you", "Address and TRN", "Payment"]
      .map(
        (title, i) =>
          `<div class="reg-review-group"><div><h5>${title}</h5><button type="button" data-reg-edit="${i}" aria-label="Change ${title.toLowerCase()}">Change</button></div><dl>${rows
            .filter(([n]) => n === i)
            .map(([, k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
            .join("")}</dl></div>`,
      )
      .join("");
    $("#regMoney").innerHTML =
      `<div><span>Pay first: registration fee</span><strong>${money(settings.registration_fee)}</strong></div><div><span>Course fee, paid separately</span><strong>${money(price())}</strong></div>`;
  }

  function show(index, { remember = true, move = true } = {}) {
    current = index;
    if (index === last) {
      checking = true;
      review();
    }
    steps.forEach((s, i) => (s.hidden = i !== index));
    progress.forEach((li, i) => {
      li.classList.toggle("done", i < index);
      if (i === index) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    $("#regStepNumber").textContent = `Step ${index + 1} of ${steps.length}`;
    form.querySelectorAll("[data-reg-next]").forEach((b, i) => {
      b.textContent = checking ? "Save and check again" : b.dataset.regNext;
    });
    // Lets the phone's Back button go back one step instead of losing the form.
    if (remember) history.pushState({ regStep: index }, "");
    if (move) {
      form.scrollIntoView({ block: "start" });
      steps[index].querySelector("h4").focus({ preventScroll: true });
    }
  }
  function next() {
    const bad = validate(current);
    if (bad) return bad.focus();
    show(checking ? last : current + 1);
  }

  form.addEventListener("click", (e) => {
    if (e.target.closest("[data-reg-next]")) next();
    else if (e.target.closest("[data-reg-back]")) show(current - 1);
    else {
      const edit = e.target.closest("[data-reg-edit]");
      if (edit) show(Number(edit.dataset.regEdit));
    }
  });
  form.addEventListener("keydown", (e) => {
    if (
      e.key === "Enter" &&
      current !== last &&
      e.target.matches("input, select")
    ) {
      e.preventDefault();
      next();
    }
  });
  form.addEventListener("input", (e) => {
    const step = e.target.closest("[data-reg-step]");
    if (step && e.target.id !== "courseSelect") {
      const note = document.getElementById(
        e.target.getAttribute("aria-describedby") ||
          "reg-error-" + (e.target.id || e.target.name || "consent"),
      );
      const group = document.getElementById("reg-error-" + e.target.name);
      (note || group)?.remove();
      e.target.removeAttribute("aria-invalid");
      e.target.removeAttribute("aria-describedby");
    }
    summary();
  });
  $("#courseSelect").onchange = courseChanged;
  // A saved request clears the form; start again from the first question.
  form.addEventListener("reset", () =>
    setTimeout(() => {
      checking = false;
      courseChanged();
      show(0, { remember: false, move: false });
      history.replaceState({ regStep: 0 }, "");
      form.querySelector(".bp-payment-help").textContent = "";
    }),
  );
  window.addEventListener("popstate", (e) => {
    const step = e.state?.regStep;
    if (!Number.isInteger(step) || step === current || !steps[step]) return;
    // Never jump past a question that still needs an answer.
    for (let i = 0; i < step; i++) if (validate(i)) return show(i, { remember: false });
    show(step, { remember: false });
  });
  // The floating shortcuts would sit on top of the answers and buttons.
  const shortcuts = $(".sticky-cta");
  if (shortcuts)
    new IntersectionObserver(([entry]) =>
      shortcuts.classList.toggle("reg-away", entry.isIntersecting),
    ).observe(form);
  history.replaceState({ ...history.state, regStep: 0 }, "");
  courseChanged();
  show(0, { remember: false, move: false });

  return {
    choose(id) {
      $("#courseSelect").value = id;
      courseChanged();
      if (current !== 0) show(0);
      $("#register").scrollIntoView({ behavior: "smooth" });
    },
    // True when everything is answered; otherwise opens the first problem.
    ready() {
      for (let i = 0; i < steps.length; i++) {
        if (!validate(i)) continue;
        if (i !== current) show(i);
        validate(i)?.focus();
        return false;
      }
      return true;
    },
    schedule: () => chosenSchedule(course()?.data.schedule, value("classTime")),
  };
}
