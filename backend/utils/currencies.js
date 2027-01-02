// The currencies the consulting side works with (service prices, proposals,
// invoices). Settings > Localization chooses which of them are offered and
// which one comes first.
const CURRENCIES = ['USD', 'EUR', 'EGP', 'SAR', 'AED', 'GBP'];
const isCurrency = value => CURRENCIES.includes(value);
module.exports = { CURRENCIES, isCurrency };
