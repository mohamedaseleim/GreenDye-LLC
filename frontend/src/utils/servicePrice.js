// Formats a consultation service's public price label, e.g.
// "Starting from USD 3,500", "تبدأ من 3,500 دولار أمريكي" or "Prix sur demande".
// Digits stay Latin in Arabic to match the rest of the site.
const NUMBER_LOCALES = { en: 'en-US', ar: 'ar-u-nu-latn', fr: 'fr-FR' };

export const formatAmount = (amount, language = 'en') => {
  try {
    return new Intl.NumberFormat(NUMBER_LOCALES[language] || 'en-US', {
      maximumFractionDigits: 2
    }).format(amount);
  } catch (error) {
    return String(amount);
  }
};

export const servicePriceLabel = (service, t, language = 'en') => {
  const amount = Number(service?.startingPrice);

  if (!Number.isFinite(amount) || amount <= 0) {
    return t('priceOnRequest');
  }

  const code = service?.currency || 'USD';
  const label = t('startingFrom', {
    amount: formatAmount(amount, language),
    currency: t(`currency_${code}`, { defaultValue: code })
  });

  if (service?.pricingModel === 'hourly') {
    return `${label} ${t('perHour')}`;
  }

  if (service?.pricingModel === 'daily') {
    return `${label} ${t('perDay')}`;
  }

  return label;
};
