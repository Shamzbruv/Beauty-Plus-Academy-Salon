// Where each payment method is offered. Methods saved before this setting are offered everywhere.
export const PAYMENT_USES = {
  registration: "Registration",
  appointments: "Appointments",
};
export const offeredFor = (method, use) =>
  !!method.enabled && (!method.uses || method.uses.includes(use));
