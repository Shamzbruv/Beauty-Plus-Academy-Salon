// The salon booking form.
import { esc, money } from "./core.js";
import { depositFor, depositPercent } from "./deposits.js";
import { guidedForm } from "./guided-form.js";
const $ = (s) => document.querySelector(s);

export const servicePrice = (s) =>
  s.data.price == null
    ? "Contact salon"
    : (s.data.price_from ? "From " : "") + money(s.data.price);
const dayName = (day) =>
  day
    ? new Intl.DateTimeFormat("en-JM", {
        dateStyle: "full",
        timeZone: "UTC",
      }).format(new Date(day + "T12:00:00Z"))
    : "";

export function initBooking({ services, settings, selected }) {
  const form = $("#bookingForm");
  if (!form) return;
  const service = () =>
    services.find((s) => s.id === $("#bookingService").value);
  const value = (name) => guide.value(name);
  const time = () => {
    const o = $("#bookingTime").selectedOptions[0];
    return o?.value ? o.textContent : "";
  };
  const deposit = () => (service() ? depositFor(service(), settings) : 0);
  const depositText = () => {
    const s = service();
    if (!s) return "";
    if (!deposit()) return "No deposit needed";
    return s.data.price == null
      ? money(deposit())
      : `${money(deposit())} (${depositPercent(s, settings)}%)`;
  };

  $("#bookingService").innerHTML =
    '<option value="">Choose a service</option>' +
    [...new Set(services.map((s) => s.data.category || "Services"))]
      .map(
        (c) =>
          `<optgroup label="${esc(c)}">${services
            .filter((s) => (s.data.category || "Services") === c)
            .map(
              (s) =>
                `<option value="${esc(s.id)}">${esc(s.title)} — ${esc(servicePrice(s))}</option>`,
            )
            .join("")}</optgroup>`,
      )
      .join("");
  $("#bookingDate").min = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Jamaica",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  function summary() {
    const s = service();
    $("#summaryService").textContent = s?.title || "Not selected";
    $("#summaryPrice").textContent = s ? servicePrice(s) : "Not selected";
    $("#summaryDeposit").textContent = depositText() || "Not selected";
    $("#summaryTime").textContent =
      [dayName(value("bookingDate")), time()].filter(Boolean).join(", ") ||
      "Not selected";
  }
  function serviceChanged() {
    const s = service();
    guide.clearErrors(0);
    $("#serviceDetails").hidden = !s;
    $("#serviceDetails").innerHTML = s
      ? `<strong>${esc(s.title)}</strong>${s.data.description ? `<p>${esc(s.data.description)}</p>` : ""}<dl>${[
          ["Price", servicePrice(s)],
          ["How long", s.data.duration],
          ["Deposit to book", depositText()],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
          .join("")}</dl>`
      : "";
    summary();
  }
  // A service without a deposit has nothing to pay for in the payment step.
  const title = form.querySelector('[data-reg-step="4"] h4'),
    help = form.querySelector('[data-reg-step="4"] .reg-help'),
    wording = [title.textContent, help.textContent];
  function paymentStep() {
    const free = !!service() && !deposit();
    $("#regPayment").hidden = free;
    $("#regPayment")
      .querySelectorAll("input")
      .forEach((x) => (x.disabled = free));
    title.textContent = free ? "No deposit is needed." : wording[0];
    help.textContent = free
      ? "You do not have to pay anything now to book this service."
      : wording[1];
  }
  function review() {
    const s = service();
    const paid = form.querySelector('[name="bp_payment"]:checked:enabled');
    $("#regMoney").innerHTML =
      `<div><span>${deposit() ? "Pay first: deposit" : "Deposit"}</span><strong>${esc(depositText())}</strong></div><div><span>Service price</span><strong>${esc(servicePrice(s))}</strong></div>`;
    return [
      [0, "Service", s.title],
      [1, "Date", dayName(value("bookingDate"))],
      [1, "Time", time()],
      [2, "Name", value("bookingName")],
      [2, "Phone", value("bookingPhone")],
      [2, "Email", value("bookingEmail")],
      [2, "Contact me by", value("bookingContactMethod")],
      [
        3,
        "Paying by",
        paid?.dataset.label || (deposit() ? "" : "No deposit needed"),
      ],
      [3, "Payment reference", value("bp_reference")],
      [3, "Your note", value("bookingNotes")],
    ];
  }
  const guide = guidedForm(form, {
    groups: ["Service", "Date and time", "About you", "Payment"],
    review,
    summary,
    onShow: paymentStep,
    onReset() {
      $("#bookingTime").innerHTML =
        '<option value="">Choose a date first</option>';
      serviceChanged();
    },
  });
  $("#bookingService").addEventListener("change", serviceChanged);
  if (services.some((s) => s.id === selected))
    $("#bookingService").value = selected;
  serviceChanged();
  guide.start();
  return { ready: guide.ready, deposit };
}
