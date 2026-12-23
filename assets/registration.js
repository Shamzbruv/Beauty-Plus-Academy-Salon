// The academy registration form.
import { esc, money } from "./core.js";
import { guidedForm } from "./guided-form.js";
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

export function initRegistration({ courses, settings, selected }) {
  const form = $("#registrationForm");
  if (!form) return;
  const course = () => courses.find((c) => c.id === $("#courseSelect").value);
  const value = (name) => guide.value(name);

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
    guide.clearErrors(0);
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

  function review() {
    const c = course();
    const paid = form.querySelector('[name="bp_payment"]:checked');
    $("#regMoney").innerHTML =
      `<div><span>Pay first: registration fee</span><strong>${money(settings.registration_fee)}</strong></div><div><span>Course fee, paid separately</span><strong>${money(price())}</strong></div>`;
    return [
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
    ];
  }

  const guide = guidedForm(form, {
    groups: ["Course", "About you", "Address and TRN", "Payment"],
    review,
    summary,
    onReset: courseChanged,
  });
  $("#courseSelect").onchange = courseChanged;
  // Arriving from "Choose this course" keeps that choice.
  if (courses.some((c) => c.id === selected)) $("#courseSelect").value = selected;
  courseChanged();
  guide.start();
  return {
    ready: guide.ready,
    schedule: () => chosenSchedule(course()?.data.schedule, value("classTime")),
  };
}
