// The deposit asked for a service. Its own setting wins; blank uses the business standard.
// The database applies the same rule and has the final say.
const given = (v) => v !== null && v !== undefined && v !== "";
export const depositPercent = (service, settings) =>
  Number(
    given(service.data.deposit_percent)
      ? service.data.deposit_percent
      : settings.deposit_percent,
  );
export function depositFor(service, settings) {
  const { price, deposit_amount } = service.data;
  if (!given(price))
    return Number(
      given(deposit_amount) ? deposit_amount : settings.variable_deposit,
    );
  return Math.round(Number(price) * depositPercent(service, settings)) / 100;
}
