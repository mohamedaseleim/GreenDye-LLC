import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, Divider, Grid, List, ListItemButton, ListItemText, ListSubheader,
  Paper, Stack, Tab, Tabs, TextField, Typography
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService';

const LANGUAGES = [['en', 'english'], ['ar', 'arabic'], ['fr', 'french']];
const GROUPS = ['account', 'network', 'admin'];
const SAMPLE = {
  name: 'Sample Name', email: 'client@example.com', phone: '+15055550100', title: 'Sample title',
  message: 'Sample message text.', subject: 'Sample subject', reference: 'CR-2027-SAMPLE01',
  applicationNumber: 'NA-2027-SAMPLE01', minutes: '10'
};

const errorText = (error, fallback) => error?.response?.data?.message || fallback;

// The email as it will read, with sample values (the same rules as the
// server: a blank line starts a paragraph, {{button}} places the button).
export const previewEmail = ({ subject, body, button }, siteName) => {
  const values = { ...SAMPLE, siteName };
  const fill = text => String(text || '').replace(/\{\{(\w+)\}\}/g, (match, name) => (name === 'button' ? match : values[name] ?? ''));
  const paragraphs = String(body || '').split(/\n\s*\n/).map(item => item.trim()).filter(Boolean);
  const lines = paragraphs.map(item => (item === '{{button}}' ? (button ? `[ ${fill(button)} ]` : '') : fill(item).replace(/\{\{button\}\}/g, ''))).filter(Boolean);
  if (button && !paragraphs.includes('{{button}}')) lines.push(`[ ${fill(button)} ]`);
  return { subject: fill(subject), text: lines.join('\n\n') };
};

export default function EmailTemplatesTab({ catalog = [], initial = {}, siteName, onSaved }) {
  const { t } = useTranslation();
  const [overrides, setOverrides] = useState(() => JSON.parse(JSON.stringify(initial || {})));
  const [selected, setSelected] = useState(catalog[0]?.key || '');
  const [language, setLanguage] = useState('en');
  // Empty: the test goes to the address of the signed-in administrator.
  const [testTo, setTestTo] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');

  const template = catalog.find(item => item.key === selected);
  const defaults = template?.defaults?.[language] || {};
  const own = overrides?.[selected]?.[language] || {};
  const value = part => own[part] ?? '';
  const effective = { subject: value('subject') || defaults.subject, body: value('body') || defaults.body, button: template?.button ? (value('button') || defaults.button) : '' };
  const preview = useMemo(() => previewEmail(effective, siteName), [effective.subject, effective.body, effective.button, siteName]); // eslint-disable-line react-hooks/exhaustive-deps
  const edited = key => Object.values(overrides?.[key] || {}).some(parts => Object.values(parts || {}).some(text => String(text || '').trim()));

  const setPart = part => event => {
    const text = event.target.value;
    setOverrides(current => ({
      ...current,
      [selected]: { ...(current[selected] || {}), [language]: { ...(current[selected]?.[language] || {}), [part]: text } }
    }));
  };
  const insert = name => setOverrides(current => {
    const body = current[selected]?.[language]?.body ?? defaults.body ?? '';
    return { ...current, [selected]: { ...(current[selected] || {}), [language]: { ...(current[selected]?.[language] || {}), body: `${body}${body.endsWith(' ') || !body ? '' : ' '}{{${name}}}` } } };
  });
  const restore = () => setOverrides(current => {
    const next = { ...current, [selected]: { ...(current[selected] || {}) } };
    delete next[selected][language];
    if (!Object.keys(next[selected]).length) delete next[selected];
    return next;
  });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const response = await adminService.updateEmailTemplates({ templates: overrides });
      setOverrides(response.data || {});
      onSaved(response.data || {});
      toast.success(t('st_saved'));
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setError('');
    try {
      const response = await adminService.testEmailTemplate({ template: selected, language, ...(testTo.trim() ? { to: testTo.trim() } : {}), draft: own });
      toast.success(response.message || t('st_testSent'));
    } catch (requestError) {
      setError(errorText(requestError, t('st_testFailed')));
    } finally {
      setTesting(false);
    }
  };

  if (!template) return <Alert severity="info">{t('st_noTemplates')}</Alert>;

  return (
    <Grid container spacing={3}>
      <Grid item xs={12}>
        <Alert severity="info">{t('st_emailsIntro')}</Alert>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </Grid>
      <Grid item xs={12} md={4}>
        <Paper variant="outlined">
          <List dense disablePadding>
            {GROUPS.map(group => (
              <React.Fragment key={group}>
                <ListSubheader>{t(`st_tplGroup_${group}`)}</ListSubheader>
                {catalog.filter(item => item.group === group).map(item => (
                  <ListItemButton key={item.key} selected={item.key === selected} onClick={() => setSelected(item.key)}>
                    <ListItemText primary={t(`st_tpl_${item.key}`)} secondary={edited(item.key) ? t('st_edited') : t('st_default')} />
                  </ListItemButton>
                ))}
              </React.Fragment>
            ))}
          </List>
        </Paper>
      </Grid>
      <Grid item xs={12} md={8}>
        <Typography variant="h6">{t(`st_tpl_${selected}`)}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{t(`st_tplDesc_${selected}`)}</Typography>
        {template.security && <Alert severity="warning" sx={{ mb: 2 }}>{t('st_securityEmail')}</Alert>}
        <Tabs value={language} onChange={(_event, code) => setLanguage(code)} sx={{ mb: 2 }}>
          {LANGUAGES.map(([code, name]) => <Tab key={code} value={code} label={t(name)} />)}
        </Tabs>
        <Stack spacing={2} dir={language === 'ar' ? 'rtl' : 'ltr'}>
          <TextField label={t('st_subject')} value={value('subject')} placeholder={defaults.subject} onChange={setPart('subject')} inputProps={{ maxLength: 200 }} InputLabelProps={{ shrink: true }} />
          <TextField label={t('st_body')} value={value('body')} placeholder={defaults.body} onChange={setPart('body')} multiline minRows={8} inputProps={{ maxLength: 5000 }} InputLabelProps={{ shrink: true }} />
          {template.button && (
            <TextField label={t('st_buttonLabel')} value={value('button')} placeholder={defaults.button} onChange={setPart('button')} inputProps={{ maxLength: 60 }} InputLabelProps={{ shrink: true }} />
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t('st_emptyUsesDefault')}</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 2 }}>
          <Typography variant="body2">{t('st_placeholders')}:</Typography>
          {[...template.placeholders, ...(template.button ? ['button'] : [])].map(name => (
            <Chip key={name} size="small" label={`{{${name}}}`} onClick={() => insert(name)} />
          ))}
        </Box>
        <Paper variant="outlined" sx={{ p: 2, mt: 2, bgcolor: 'grey.50' }} dir={language === 'ar' ? 'rtl' : 'ltr'}>
          <Typography variant="overline">{t('st_preview')}</Typography>
          <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>{preview.subject}</Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>{preview.text}</Typography>
        </Paper>
        <Divider sx={{ my: 2 }} />
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="contained" onClick={save} disabled={saving}>{saving ? t('st_saving') : t('st_saveTemplates')}</Button>
          <Button onClick={restore} disabled={!Object.keys(own).length}>{t('st_restoreDefault')}</Button>
          <TextField size="small" type="email" label={t('st_testTo')} placeholder={t('st_testToPlaceholder')} InputLabelProps={{ shrink: true }} value={testTo} onChange={event => setTestTo(event.target.value)} sx={{ minWidth: 260 }} />
          <Button variant="outlined" onClick={sendTest} disabled={testing}>{testing ? t('st_sending') : t('st_sendTest')}</Button>
        </Box>
      </Grid>
    </Grid>
  );
}
