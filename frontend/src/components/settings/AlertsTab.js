import React, { useState } from 'react';
import { Alert, Box, Button, FormControlLabel, FormGroup, Grid, MenuItem, Switch, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService';

const EVENTS = ['consultationRequest', 'contactMessage', 'publicInquiry', 'networkApplication'];
const errorText = (error, fallback) => error?.response?.data?.message || fallback;

// Which new activity emails the administrator, where and in which language,
// and whether users get their notifications by email.
export default function AlertsTab({ initial, contactEmail, onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => ({
    adminEmail: initial?.adminEmail || '',
    language: initial?.language || '',
    userNotificationEmails: initial?.userNotificationEmails !== false,
    events: Object.fromEntries(EVENTS.map(event => [event, initial?.events?.[event] !== false]))
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const response = await adminService.updateAlertSettings(form);
      onSaved(response.data);
      toast.success(t('st_saved'));
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 3 }}>{t('st_alertsIntro')}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <TextField
            fullWidth
            type="email"
            label={t('st_alertEmail')}
            value={form.adminEmail}
            onChange={event => setForm(current => ({ ...current, adminEmail: event.target.value }))}
            placeholder={contactEmail}
            helperText={t('st_alertEmailHelp', { email: contactEmail || '—' })}
          />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField
            select
            fullWidth
            label={t('st_alertLanguage')}
            value={form.language}
            onChange={event => setForm(current => ({ ...current, language: event.target.value }))}
          >
            <MenuItem value="">{t('st_siteDefaultLanguage')}</MenuItem>
            <MenuItem value="en">{t('english')}</MenuItem>
            <MenuItem value="ar">{t('arabic')}</MenuItem>
            <MenuItem value="fr">{t('french')}</MenuItem>
          </TextField>
        </Grid>
        <Grid item xs={12}>
          <Typography variant="h6">{t('st_alertEvents')}</Typography>
          <FormGroup>
            {EVENTS.map(event => (
              <FormControlLabel
                key={event}
                control={<Switch checked={form.events[event]} onChange={(_e, checked) => setForm(current => ({ ...current, events: { ...current.events, [event]: checked } }))} />}
                label={t(`st_alert_${event}`)}
              />
            ))}
            <FormControlLabel control={<Switch checked disabled />} label={t('st_alert_screening')} />
          </FormGroup>
        </Grid>
        <Grid item xs={12}>
          <Typography variant="h6">{t('st_userEmails')}</Typography>
          <FormControlLabel
            control={<Switch checked={form.userNotificationEmails} onChange={(_e, checked) => setForm(current => ({ ...current, userNotificationEmails: checked }))} />}
            label={t('st_userNotificationEmails')}
          />
          <Typography variant="body2" color="text.secondary">{t('st_userEmailsHelp')}</Typography>
        </Grid>
        <Grid item xs={12}>
          <Button variant="contained" onClick={save} disabled={saving}>{saving ? t('st_saving') : t('st_save')}</Button>
        </Grid>
      </Grid>
    </Box>
  );
}
