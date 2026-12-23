// Pure rendering shared by the studio, customer invoice page and email worker.
export const htmlEscape = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const invoiceNumber = (i) =>
  "BP-" + String(i?.number || 0).padStart(6, "0");
export const jmd = (v) =>
  "JMD " +
  Number(v || 0).toLocaleString("en-JM", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function publicHTTPS(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" &&
      !["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(u.hostname)
      ? u.href
      : "";
  } catch {
    return "";
  }
}
// What a student needs after registering: their choices, how to pay, and what to bring.
export function courseDetails(doc) {
  const q = doc.request;
  if (q?.kind !== "enrollment") return null;
  const i = doc.invoice,
    b = doc.business || {},
    balance = Math.max(0, Number(i.total) - Number(i.paid)),
    due = Math.min(balance, Number(i.due_now) || 0),
    method = (b.payments || []).find((p) => p.id === q.payment_method),
    reference = q.reference || "";
  let how = "";
  if (method?.provider === "cash")
    how = `Bring cash to ${b.address || "the salon"}.`;
  else if (method?.provider === "wipay")
    how =
      "Pay online with WiPay using your debit or credit card. If your card payment did not finish, message us on WhatsApp and we will help you.";
  else if (method) how = method.instructions || method.label;
  else how = "Message us on WhatsApp and we will tell you how to pay.";
  const whatsapp = String(b.whatsapp || "").replace(/\D/g, "");
  const open =
    Number(i.paid) <= 0 &&
    due > 0 &&
    !["void", "refunded"].includes(i.status) &&
    q.status !== "cancelled";
  return {
    facts: [
      ["Course", q.course],
      ["Class time", q.schedule],
      ["Starts", q.start],
      ["How you will study", q.approach === "Scheduled class" ? "" : q.approach],
      ["Training kit", q.kit ? "Included" : ""],
      ["Your reference", reference],
    ].filter(([, v]) => v),
    pay: open ? { amount: due, how, later: balance - due } : null,
    bring: q.status === "cancelled" ? [] : (q.bring || []).filter(Boolean),
    whatsapp: whatsapp
      ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello, I registered for ${q.course || "a course"}. My reference is ${reference}. Name: ${i.customer_name}`)}`
      : "",
  };
}
const factRows = (facts) =>
  facts
    .map(
      ([k, v]) =>
        `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e6e9f1;color:#5b6780;width:38%;vertical-align:top">${htmlEscape(k)}</td><td style="padding:9px 0;border-bottom:1px solid #e6e9f1;font-weight:bold;word-break:break-word">${htmlEscape(v)}</td></tr>`,
    )
    .join("");
function courseHTML(doc) {
  const c = courseDetails(doc);
  if (!c) return "";
  const head = (t) =>
    `<h2 style="font:22px/1.3 Georgia,serif;color:#071a52;margin:28px 0 10px">${t}</h2>`;
  return `${head("Your class")}<table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px;line-height:1.5">${factRows(c.facts)}</table>${c.pay ? `${head("Pay " + jmd(c.pay.amount) + " now")}<div style="background:#fff6dc;border-left:4px solid #d6a83d;padding:16px 18px;font-size:15px;line-height:1.7"><p style="margin:0 0 8px">This is your registration fee. Use your reference when you pay.</p><p style="margin:0;white-space:pre-line">${htmlEscape(c.pay.how)}</p>${c.pay.later > 0 ? `<p style="margin:10px 0 0">Your course fee of <strong>${jmd(c.pay.later)}</strong> is paid separately.</p>` : ""}</div>` : ""}${c.bring.length ? `${head("What you need to register")}<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.8">${c.bring.map((x) => `<li>${htmlEscape(x)}</li>`).join("")}</ul>` : ""}`;
}
export function invoiceHTML(doc, print = false) {
  const i = doc.invoice,
    b = doc.business || {},
    s = doc.branding || {},
    accent = /^#[0-9a-f]{6}$/i.test(s.invoice_accent)
      ? s.invoice_accent
      : "#071a52",
    logo = publicHTTPS(s.invoice_logo),
    balance = ["void", "refunded"].includes(i.status)
      ? 0
      : Math.max(0, Number(i.total) - Number(i.paid));
  return `<article class="invoice-sheet" style="--invoice-accent:${accent};background:#fff;color:#20383c;padding:36px;font:14px/1.65 Arial,sans-serif;max-width:820px;margin:auto"><header style="display:flex;justify-content:space-between;gap:25px;border-bottom:3px solid ${accent};padding-bottom:24px"><div>${logo ? `<img src="${htmlEscape(logo)}" alt="${htmlEscape(b.name)}" style="max-width:160px;max-height:80px;object-fit:contain">` : ""}<h2 style="font:28px Georgia;margin:10px 0">${htmlEscape(b.name || "Beauty Plus")}</h2><p>${htmlEscape(b.address)}<br>${htmlEscape(b.phone)} · ${htmlEscape(b.email)}</p></div><div style="text-align:right"><span style="letter-spacing:3px;font-size:11px">INVOICE</span><h2>${invoiceNumber(i)}</h2><p>${new Date(i.created_at).toLocaleDateString("en-JM", { timeZone: "America/Jamaica" })}<br><strong>${htmlEscape(i.status.toUpperCase())}</strong></p></div></header><div style="display:flex;justify-content:space-between;gap:25px;padding:26px 0"><div><small>BILLED TO</small><h3 style="margin:8px 0">${htmlEscape(i.customer_name)}</h3><div>${htmlEscape(i.customer_email)}<br>${htmlEscape(i.customer_phone)}</div></div><div style="text-align:right"><small>${htmlEscape(i.source_kind === "booking" ? "APPOINTMENT" : "REFERENCE")}</small><p>${htmlEscape(doc.request?.date || doc.order?.delivery?.name || i.source_kind)} ${htmlEscape(doc.request?.time || "")}</p></div></div><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr style="background:#f1f4ef"><th style="padding:12px">Description</th><th style="padding:12px;text-align:right">Qty</th><th style="padding:12px;text-align:right">Unit price</th><th style="padding:12px;text-align:right">Amount</th></tr></thead><tbody>${i.items.map((l) => `<tr><td style="padding:15px 12px;border-bottom:1px solid #e8ede8">${htmlEscape(l.name)}</td><td style="padding:15px 12px;text-align:right">${l.quantity}</td><td style="padding:15px 12px;text-align:right">${jmd(l.unit_price)}</td><td style="padding:15px 12px;text-align:right">${jmd(l.line_total)}</td></tr>`).join("")}</tbody></table><div style="max-width:340px;margin:25px 0 25px auto">${[
    ["Subtotal", i.subtotal],
    ["Tax", i.tax],
    ["Discount", -Number(i.discount)],
    ["Delivery", i.delivery_fee],
    ["Invoice total", i.total],
    ["Payments received", i.paid],
    ["Refunded", i.refunded],
    ["Outstanding balance", balance],
  ]
    .map(
      ([label, v]) =>
        `<div style="display:flex;justify-content:space-between;gap:20px;padding:7px 0;${["Invoice total", "Outstanding balance"].includes(label) ? "font-weight:bold;border-top:1px solid #dce4dd" : ""}"><span>${label}</span><span>${jmd(v)}</span></div>`,
    )
    .join(
      "",
    )}</div>${Number(i.due_now) > 0 && balance > 0 ? `<p style="padding:15px;background:#f3efdf"><strong>Requested now: ${jmd(Math.min(balance, i.due_now))}</strong><br>${courseDetails(doc) ? "The rest is your course fee, paid separately." : "The outstanding balance includes any amount due after your deposit."}</p>` : ""}${courseHTML(doc)}${doc.order?.address ? `<p><strong>Delivery address</strong><br>${htmlEscape(doc.order.address)}</p>` : ""}<footer style="border-top:1px solid #e1e7e0;padding-top:20px;font-size:12px;color:#71817b"><p>${htmlEscape(s.invoice_footer || "Thank you for choosing Beauty Plus.")}</p>${i.source_kind === "store" && s.receipt_message ? `<p>${htmlEscape(s.receipt_message)}</p>` : ""}<p>${htmlEscape(b.cancellation_policy || "")}</p><p>Payments are confirmed by the salon. An unpaid invoice is not proof of payment.</p></footer></article>`;
}
const bookingTime = (b) =>
  b?.start
    ? new Intl.DateTimeFormat("en-JM", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "America/Jamaica",
      }).format(new Date(b.start))
    : "";
export function fillTemplate(text, doc) {
  const i = doc.invoice,
    b = doc.business || {};
  const vars = {
    customer_name: i.customer_name,
    business_name: b.name || "Beauty Plus",
    invoice_number: invoiceNumber(i),
    total: jmd(i.total),
    due: jmd(Math.max(0, i.total - i.paid)),
    appointment_date: bookingTime(doc.booking) || [doc.request?.date, doc.request?.time]
      .filter(Boolean)
      .join(" · "),
    status: doc.request?.status || doc.order?.status || i.status,
    service: doc.booking?.service || i.items?.[0]?.name || "",
  };
  return String(text || "").replace(
    /\{\{\s*(\w+)\s*\}\}/g,
    (_, key) => vars[key] ?? "",
  );
}
const emailAccent = (doc) =>
  /^#[0-9a-f]{6}$/i.test(doc.branding?.email_accent)
    ? doc.branding.email_accent
    : "#071a52";
function emailFrame(doc, t, content) {
  const b = doc.business || {},
    s = doc.branding || {},
    accent = emailAccent(doc),
    logo = publicHTTPS(s.email_logo || s.invoice_logo);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:28px 12px;background:#f5f5ef;color:#203a3f;font-family:Arial,sans-serif"><table role="presentation" style="max-width:620px;width:100%;margin:auto;border-collapse:collapse;background:white;border-radius:14px;overflow:hidden"><tr><td style="background:${accent};padding:32px;color:white;border-bottom:5px solid #d6a83d">${logo ? `<img src="${htmlEscape(logo)}" alt="${htmlEscape(b.name)}" style="width:120px;height:auto;background:white;border-radius:10px;padding:8px">` : ""}<p style="font-size:10px;letter-spacing:3px;margin:18px 0;color:#f5d47a">${htmlEscape(b.name || "BEAUTY PLUS")}</p><h1 style="font:34px/1.2 Georgia,serif;margin:12px 0">${htmlEscape(fillTemplate(t.heading, doc))}</h1></td></tr><tr><td style="padding:32px"><div style="font-size:15px;line-height:1.85;white-space:pre-line">${htmlEscape(fillTemplate(t.body, doc)).replace(/\\n/g, "\n")}</div>${content}<p style="font-size:12px;line-height:1.8;color:#7a887d">${htmlEscape(fillTemplate(t.footer, doc))}</p></td></tr><tr><td style="padding:24px 32px;background:#f6f6f0;font-size:11px;color:#74827b;line-height:1.8">${htmlEscape(b.name)}<br>${htmlEscape(b.address)}<br><a href="mailto:${htmlEscape(s.email_reply_to || b.email)}">${htmlEscape(s.email_reply_to || b.email)}</a> · ${htmlEscape(b.phone)}</td></tr></table></body></html>`;
}
export function emailHTML(doc, t, invoiceURL) {
  const i = doc.invoice,
    course = courseDetails(doc),
    accent = emailAccent(doc);
  return emailFrame(
    doc,
    t,
    `${courseHTML(doc)}<table role="presentation" style="width:100%;background:#f6f5ee;margin:26px 0;border-radius:10px"><tr><td style="padding:22px"><small style="color:#8b917c">${invoiceNumber(i)}</small><h2 style="font:28px Georgia;margin:10px 0">${jmd(i.total)}</h2><p style="font-size:12px">Status: ${htmlEscape(i.status)} · Outstanding: ${jmd(Math.max(0, i.total - i.paid))}</p></td></tr></table><p style="text-align:center"><a href="${htmlEscape(invoiceURL)}" style="display:inline-block;padding:15px 25px;border-radius:7px;background:${accent};color:white;text-decoration:none;font-size:15px">View your invoice</a>${course?.whatsapp ? `<br><a href="${htmlEscape(course.whatsapp)}" style="display:inline-block;margin-top:12px;padding:13px 25px;border-radius:7px;border:1px solid ${accent};color:${accent};text-decoration:none;font-size:15px">Message us on WhatsApp</a>` : ""}</p>`,
  );
}
// The salon's own alert: who booked, what and when, and one button to deal with it.
export function bookingAlertHTML(doc, t, adminURL) {
  const b = doc.booking,
    accent = emailAccent(doc),
    digits = String(b.phone || "").replace(/\D/g, ""),
    whatsapp = digits.length === 10 ? "1" + digits : digits,
    message = `Hello ${b.name}, this is ${doc.business?.name || "Beauty Plus"} about your ${b.service} booking.`,
    button = (url, text, filled) =>
      `<a href="${htmlEscape(url)}" style="display:inline-block;margin:6px 4px;padding:${filled ? "17px 30px" : "12px 20px"};border-radius:8px;${filled ? "background:#d6a83d;color:#071a52;font-weight:bold;font-size:17px" : `border:1px solid ${accent};color:${accent};font-size:14px`};text-decoration:none">${text}</a>`,
    head = (text) =>
      `<h2 style="font:22px/1.3 Georgia,serif;color:${accent};margin:30px 0 10px">${text}</h2>`,
    owed = Number(b.deposit) > 0,
    steps = [
      "Check that you can take this appointment.",
      owed
        ? `Check whether the ${jmd(b.deposit)} deposit has come in.`
        : "No deposit is needed for this service.",
      "Set the booking to Confirmed and save. The client gets an update by email.",
    ];
  return emailFrame(
    doc,
    t,
    `<table role="presentation" style="width:100%;margin:26px 0 8px;border-collapse:collapse;background:#fff6dc;border-left:5px solid #d6a83d"><tr><td style="padding:22px 24px"><p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;color:#7a5c12">APPOINTMENT REQUEST</p><p style="margin:0;font:25px/1.3 Georgia,serif;color:#071a52">${htmlEscape(b.service)}</p><p style="margin:10px 0 0;font-size:17px;line-height:1.5;font-weight:bold;color:#071a52">${htmlEscape(bookingTime(b))}</p></td></tr></table><p style="text-align:center;margin:24px 0 0">${button(adminURL, "Open this booking in your admin", true)}</p>${head("The client")}<table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px;line-height:1.5">${factRows(
      [
        ["Name", b.name],
        ["Phone", b.phone],
        ["Email", b.email],
        ["Contact them by", b.contact],
        ["Their note", b.notes],
      ].filter(([, v]) => v),
    )}</table><p style="text-align:center;margin:16px 0 0">${whatsapp.length >= 11 ? button(`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`, "WhatsApp client") : ""}${digits.length >= 7 ? button("tel:" + (digits.length >= 10 ? "+" + whatsapp : digits), "Call client") : ""}</p>${head("The money")}<table role="presentation" style="width:100%;border-collapse:collapse;font-size:15px;line-height:1.5">${factRows(
      [
        ["Service price", b.price == null ? "To be agreed" : jmd(b.price)],
        ["Deposit", owed ? jmd(b.deposit) + " (check that it is paid)" : "None"],
        ["Paying by", b.payment],
        ["Payment reference", b.payment_reference],
        ["Invoice", invoiceNumber(doc.invoice)],
      ].filter(([, v]) => v),
    )}</table>${head("What to do now")}<ol style="margin:0 0 26px;padding-left:22px;font-size:15px;line-height:1.9">${steps.map((x) => `<li>${htmlEscape(x)}</li>`).join("")}</ol>`,
  );
}
