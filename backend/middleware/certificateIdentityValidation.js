const normalizeOptionalText = (
  value
) => {
  if (
    value === undefined
    || value === null
  ) {
    return undefined;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();

  return normalized || undefined;
};

const validateCertificateIdentity = (
  req,
  res,
  next
) => {
  const errors = [];

  const country =
    normalizeOptionalText(
      req.body.country
    );

  const nationalId =
    normalizeOptionalText(
      req.body.nationalId
    );

  const passportNumber =
    normalizeOptionalText(
      req.body.passportNumber
    );

  if (country === null) {
    errors.push(
      'Country must be a string'
    );
  } else if (
    country
    && !/^[A-Za-z]{2}$/.test(country)
  ) {
    errors.push(
      'Country must be a two-letter ISO code'
    );
  }

  if (nationalId === null) {
    errors.push(
      'National ID must be a string'
    );
  } else if (
    nationalId
    && !/^[A-Za-z0-9-]{4,32}$/.test(
      nationalId
    )
  ) {
    errors.push(
      'National ID must contain 4 to 32 '
      + 'letters, numbers, or hyphens'
    );
  }

  if (passportNumber === null) {
    errors.push(
      'Passport number must be a string'
    );
  } else if (
    passportNumber
    && !/^[A-Za-z0-9-]{3,32}$/.test(
      passportNumber
    )
  ) {
    errors.push(
      'Passport number must contain 3 to 32 '
      + 'letters, numbers, or hyphens'
    );
  }

  if (errors.length) {
    return res.status(400).json({
      success: false,
      message: errors[0],
      errors
    });
  }

  if (country) {
    req.body.country =
      country.toUpperCase();
  } else {
    delete req.body.country;
  }

  if (nationalId) {
    req.body.nationalId = nationalId;
  } else {
    delete req.body.nationalId;
  }

  if (passportNumber) {
    req.body.passportNumber =
      passportNumber.toUpperCase();
  } else {
    delete req.body.passportNumber;
  }

  return next();
};

module.exports = {
  validateCertificateIdentity
};
