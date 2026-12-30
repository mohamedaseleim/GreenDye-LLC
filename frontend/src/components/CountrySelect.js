import React, { useMemo } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { countryOptions } from '../utils/countries';

// A searchable list of countries, named in the page language. The value is
// an ISO 3166-1 alpha-2 code ('' when nothing is chosen).
export default function CountrySelect({
  value,
  onChange,
  language = 'en',
  label,
  required = false,
  error = false,
  helperText,
  id = 'country'
}) {
  const options = useMemo(() => countryOptions(language), [language]);
  const selected = options.find(option => option.code === value) || null;

  return (
    <Autocomplete
      id={id}
      options={options}
      value={selected}
      autoHighlight
      getOptionLabel={option => option.name}
      isOptionEqualToValue={(option, current) => option.code === current.code}
      onChange={(_event, option) => onChange(option ? option.code : '')}
      renderInput={params => (
        <TextField
          {...params}
          label={label}
          required={required}
          error={error}
          helperText={helperText}
          inputProps={{ ...params.inputProps, autoComplete: 'country-name' }}
        />
      )}
    />
  );
}
