// Shows a long form one small step at a time, with plain messages and a review at the end.
import { esc } from "./core.js";
const $ = (s) => document.querySelector(s);

export function guidedForm(form, { groups, review, summary, onShow, onReset }) {
  const steps = [...form.querySelectorAll("[data-reg-step]")];
  const last = steps.length - 1;
  const progress = form.querySelectorAll(".reg-progress li");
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
      el.type === "email" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())
    )
      return "That email does not look right. It should look like name@gmail.com.";
    if (el.type === "tel" && el.value.replace(/\D/g, "").length < 7)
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

  function drawReview() {
    const rows = review().filter(([, , v]) => v);
    $("#regReview").innerHTML = groups
      .map(
        (title, i) =>
          `<div class="reg-review-group"><div><h5>${title}</h5><button type="button" data-reg-edit="${i}" aria-label="Change ${title.toLowerCase()}">Change</button></div><dl>${rows
            .filter(([n]) => n === i)
            .map(([, k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
            .join("")}</dl></div>`,
      )
      .join("");
  }

  function show(index, { remember = true, move = true } = {}) {
    current = index;
    if (index === last) {
      checking = true;
      drawReview();
    }
    onShow?.(index);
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
    if (!checking) return show(current + 1);
    // A change can reopen an earlier question, such as the time after a new service.
    const open = steps.findIndex((_, i) => i < last && validate(i));
    if (open < 0) return show(last);
    show(open);
    validate(open)?.focus();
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
    if (step) {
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
  // A saved request clears the form; start again from the first question.
  form.addEventListener("reset", () =>
    setTimeout(() => {
      checking = false;
      onReset();
      show(0, { remember: false, move: false });
      history.replaceState({ regStep: 0 }, "");
      form.querySelector(".bp-payment-help").textContent = "";
    }),
  );
  window.addEventListener("popstate", (e) => {
    const step = e.state?.regStep;
    if (!Number.isInteger(step) || step === current || !steps[step]) return;
    // Never jump past a question that still needs an answer.
    for (let i = 0; i < step; i++)
      if (validate(i)) return show(i, { remember: false });
    show(step, { remember: false });
  });
  history.replaceState({ ...history.state, regStep: 0 }, "");

  return {
    value,
    clearErrors: (index) => clearErrors(steps[index]),
    start: () => show(0, { remember: false, move: false }),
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
  };
}
