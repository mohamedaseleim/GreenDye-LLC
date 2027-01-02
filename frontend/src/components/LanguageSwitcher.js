import React from 'react';
import { FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../contexts/LanguageContext';

const NAMES = { en: 'english', ar: 'arabic', fr: 'french' };

// Only the languages offered in Settings > Localization; none to pick from
// when the site has one language.
export default function LanguageSwitcher({ color = 'inherit' }) {
  const { t } = useTranslation();
  const { language, changeLanguage, availableLanguages = ['en', 'ar', 'fr'] } = useLanguage();
  if (availableLanguages.length < 2) return null;
  return (
    <FormControl size="small" sx={{ minWidth: 122, '& .MuiInputLabel-root,& .MuiSelect-select,& .MuiSvgIcon-root': { color } }}>
      <InputLabel id="language-label">{t('language')}</InputLabel>
      <Select labelId="language-label" value={language} label={t('language')} onChange={event => changeLanguage(event.target.value)}>
        {availableLanguages.map(code => <MenuItem key={code} value={code}>{t(NAMES[code])}</MenuItem>)}
      </Select>
    </FormControl>
  );
}
