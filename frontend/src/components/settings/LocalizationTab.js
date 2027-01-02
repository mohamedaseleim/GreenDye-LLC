import React, { useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Checkbox, FormControlLabel, FormGroup, Grid, MenuItem, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService';
import { loadPublicSettings } from '../../services/publicSettings';

const LANGUAGES = [['en', 'english'], ['ar', 'arabic'], ['fr', 'french']];
const DATE_STYLES = ['auto', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];
const COMMON_ZONES = ['UTC', 'America/Denver', 'America/New_York', 'Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London', 'Europe/Paris'];
const errorText = (error, fallback) => error?.response?.data?.message || fallback;

const zones = () => {
  try {
    return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : COMMON_ZONES;
  } catch {
    return COMMON_ZONES;
  }
};

// Languages, currencies and dates of the whole site.
export default function LocalizationTab({ initial, currencies = [], onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => ({ ...initial }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const timeZones = useMemo(zones, []);

  const toggle = (field, code) => (_event, checked) => setForm(current => {
    const list = new Set(current[field] || []);
    if (checked) list.add(code); else list.delete(code);
    return { ...current, [field]: [...list] };
  });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const response = await adminService.updateLocalizationSettings(form);
      onSaved(response.data);
      setForm({ ...response.data });
      loadPublicSettings({ fresh: true });
      toast.success(t('st_saved'));
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const styleLabel = style => (style === 'auto' ? t('st_dateAuto') : style);

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 3 }}>{t('st_localizationIntro')}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Typography variant="h6">{t('st_languages')}</Typography>
          <FormGroup row>
            {LANGUAGES.map(([code, name]) => (
              <FormControlLabel key={code} label={t(name)} control={<Checkbox checked={(form.availableLanguages || []).includes(code)} onChange={toggle('availableLanguages', code)} />} />
            ))}
          </FormGroup>
          <TextField select fullWidth sx={{ mt: 2 }} label={t('st_defaultLanguage')} value={form.defaultLanguage || 'en'} onChange={event => setForm(current => ({ ...current, defaultLanguage: event.target.value }))} helperText={t('st_defaultLanguageHelp')}>
            {LANGUAGES.filter(([code]) => (form.availableLanguages || []).includes(code)).map(([code, name]) => <MenuItem key={code} value={code}>{t(name)}</MenuItem>)}
          </TextField>
        </Grid>
        <Grid item xs={12} md={6}>
          <Typography variant="h6">{t('st_currencies')}</Typography>
          <FormGroup row>
            {currencies.map(code => (
              <FormControlLabel key={code} label={code} control={<Checkbox checked={(form.availableCurrencies || []).includes(code)} onChange={toggle('availableCurrencies', code)} />} />
            ))}
          </FormGroup>
          <TextField select fullWidth sx={{ mt: 2 }} label={t('st_defaultCurrency')} value={form.defaultCurrency || 'USD'} onChange={event => setForm(current => ({ ...current, defaultCurrency: event.target.value }))} helperText={t('st_currencyHelp')}>
            {currencies.filter(code => (form.availableCurrencies || []).includes(code)).map(code => <MenuItem key={code} value={code}>{code}</MenuItem>)}
          </TextField>
        </Grid>
        <Grid item xs={12} md={6}>
          <Typography variant="h6">{t('st_dates')}</Typography>
          <TextField select fullWidth label={t('st_dateFormat')} value={form.dateStyle || 'auto'} onChange={event => setForm(current => ({ ...current, dateStyle: event.target.value }))}>
            {DATE_STYLES.map(style => <MenuItem key={style} value={style}>{styleLabel(style)}</MenuItem>)}
          </TextField>
        </Grid>
        <Grid item xs={12} md={6}>
          <Typography variant="h6" sx={{ visibility: 'hidden' }}>{t('st_dates')}</Typography>
          <Autocomplete
            options={['', ...timeZones]}
            value={form.timeZone || ''}
            onChange={(_event, zone) => setForm(current => ({ ...current, timeZone: zone || '' }))}
            getOptionLabel={zone => (zone ? zone : t('st_visitorTimeZone'))}
            renderInput={params => <TextField {...params} label={t('st_timeZone')} helperText={t('st_timeZoneHelp')} />}
          />
        </Grid>
        <Grid item xs={12}>
          <Button variant="contained" onClick={save} disabled={saving}>{saving ? t('st_saving') : t('st_save')}</Button>
        </Grid>
      </Grid>
    </Box>
  );
}
