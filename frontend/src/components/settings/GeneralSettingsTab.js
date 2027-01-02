import React, { useState } from 'react';
import { Alert, Box, Button, Grid, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService';
import { assetUrl } from '../../contexts/SiteSettingsContext';
import { loadPublicSettings } from '../../services/publicSettings';

const SOCIAL = [
  ['facebook', 'Facebook'],
  ['twitter', 'X (Twitter)'],
  ['linkedin', 'LinkedIn'],
  ['instagram', 'Instagram'],
  ['youtube', 'YouTube']
];

const errorText = (error, fallback) => error?.response?.data?.message || fallback;

// The site's name, description, logo and favicon, and the contact details
// and links shown on the contact page and used by emails and alerts.
export default function GeneralSettingsTab({ initial, onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => ({ ...initial, socialMedia: { ...(initial?.socialMedia || {}) } }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = name => event => setForm(current => ({ ...current, [name]: event.target.value }));
  const setSocial = name => event => setForm(current => ({ ...current, socialMedia: { ...current.socialMedia, [name]: event.target.value } }));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const response = await adminService.updateGeneralSettings(form);
      onSaved(response.data);
      loadPublicSettings({ fresh: true });
      toast.success(t('st_saved'));
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const preview = value => (value ? <Box component="img" src={assetUrl(value)} alt="" sx={{ height: 40, maxWidth: 160, objectFit: 'contain', mt: 1 }} /> : null);

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 3 }}>{t('st_generalIntro')}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Grid container spacing={3}>
        <Grid item xs={12}><Typography variant="h6">{t('st_siteIdentity')}</Typography></Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth required label={t('st_siteName')} value={form.siteName || ''} onChange={set('siteName')} inputProps={{ maxLength: 120 }} helperText={t('st_siteNameHelp')} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth multiline minRows={2} label={t('st_siteDescription')} value={form.siteDescription || ''} onChange={set('siteDescription')} inputProps={{ maxLength: 300 }} helperText={t('st_siteDescriptionHelp')} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth label={t('st_siteLogo')} value={form.siteLogo || ''} onChange={set('siteLogo')} placeholder="/uploads/page/logo.png" helperText={t('st_imageHelp')} />
          {preview(form.siteLogo)}
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth label={t('st_favicon')} value={form.favicon || ''} onChange={set('favicon')} placeholder="/uploads/page/favicon.png" helperText={t('st_imageHelp')} />
          {preview(form.favicon)}
        </Grid>

        <Grid item xs={12}><Typography variant="h6">{t('st_contactDetails')}</Typography></Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth type="email" label={t('st_contactEmail')} value={form.contactEmail || ''} onChange={set('contactEmail')} helperText={t('st_contactEmailHelp')} />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField fullWidth label={t('st_contactPhone')} value={form.contactPhone || ''} onChange={set('contactPhone')} inputProps={{ dir: 'ltr' }} placeholder="+1 505 990 8818" />
        </Grid>
        <Grid item xs={12}>
          <TextField fullWidth label={t('st_contactAddress')} value={form.contactAddress || ''} onChange={set('contactAddress')} inputProps={{ maxLength: 300, dir: 'auto' }} />
        </Grid>

        <Grid item xs={12}><Typography variant="h6">{t('st_socialLinks')}</Typography></Grid>
        {SOCIAL.map(([key, label]) => (
          <Grid item xs={12} md={6} key={key}>
            <TextField fullWidth label={label} value={form.socialMedia?.[key] || ''} onChange={setSocial(key)} inputProps={{ dir: 'ltr' }} placeholder={`https://${key === 'twitter' ? 'x' : key}.com/...`} />
          </Grid>
        ))}
        <Grid item xs={12}>
          <Button variant="contained" onClick={save} disabled={saving || !String(form.siteName || '').trim()}>
            {saving ? t('st_saving') : t('st_save')}
          </Button>
        </Grid>
      </Grid>
    </Box>
  );
}
