import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, MenuItem, Paper, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead,
  TablePagination, TableRow, TextField, Tooltip, Typography
} from '@mui/material';
import { Edit as EditIcon, Lock as LockIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../services/adminService';
import { setTextOverrides } from '../services/textOverrides';
import enTexts from '../locales/en/translation.json';
import TEXT_GROUPS from '../locales/text-index.json';

const LANGUAGES = [['en', 'english'], ['ar', 'arabic'], ['fr', 'french']];
// The file lists the keys of each part of the site; here, key -> part.
export const TEXT_INDEX = Object.fromEntries(Object.entries(TEXT_GROUPS).flatMap(([group, keys]) => keys.map(key => [key, group])));
// The parts of the site, in the order of a visit; "unused" texts (left from
// earlier versions) are not listed.
export const GROUPS = ['layout', 'home', 'about', 'contact', 'services', 'learning', 'consultation', 'inquiry', 'join', 'verifyCertificate', 'verifyConsultant', 'account', 'clientArea', 'pages', 'titles', 'admin'];
const SITE_GROUPS = GROUPS.filter(group => group !== 'admin');
const USED_GROUPS = new Set(Object.values(TEXT_INDEX));
const placeholders = text => [...String(text || '').matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map(match => match[1]);
const short = (text, max = 110) => (String(text || '').length > max ? `${String(text).slice(0, max)}…` : String(text || ''));
const errorText = (error, fallback) => error?.response?.data?.message || fallback;

// The public texts of one language, for the running site.
const forLanguage = (overrides, language) => Object.fromEntries(
  Object.entries(overrides).filter(([, texts]) => texts?.[language]).map(([key, texts]) => [key, texts[language]])
);

export default function AdminSiteTexts() {
  const { t, i18n } = useTranslation();
  const [base, setBase] = useState({ en: enTexts, ar: null, fr: null });
  const [overrides, setOverrides] = useState({});
  const [locked, setLocked] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [group, setGroup] = useState('site');
  const [search, setSearch] = useState('');
  const [editedOnly, setEditedOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminService.getSiteTexts(),
      import('../locales/ar/translation.json'),
      import('../locales/fr/translation.json')
    ]).then(([response, ar, fr]) => {
      if (!active) return;
      setOverrides(response.data || {});
      setLocked(new Set(response.locked || []));
      setBase({ en: enTexts, ar: ar.default || ar, fr: fr.default || fr });
    }).catch(requestError => {
      if (active) setError(errorText(requestError, t('stx_loadFailed')));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [t]);

  const current = (key, language) => overrides[key]?.[language] || base[language]?.[key] || '';
  const isEdited = key => Boolean(overrides[key] && Object.values(overrides[key]).some(Boolean));

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return Object.keys(enTexts).filter(key => {
      const place = TEXT_INDEX[key] || 'unused';
      if (place === 'unused') return false;
      if (group === 'site' ? !SITE_GROUPS.includes(place) : group !== 'all' && place !== group) return false;
      if (editedOnly && !isEdited(key)) return false;
      if (!needle) return true;
      return key.toLowerCase().includes(needle) || LANGUAGES.some(([language]) => current(key, language).toLowerCase().includes(needle));
    });
  }, [search, group, editedOnly, overrides, base]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setPage(0); }, [search, group, editedOnly]);

  const open = key => setEditing({ key, texts: Object.fromEntries(LANGUAGES.map(([language]) => [language, overrides[key]?.[language] || ''])) });

  const save = async () => {
    setSaving(true);
    try {
      const response = await adminService.updateSiteText(editing.key, editing.texts);
      const next = { ...overrides };
      if (response.data) next[editing.key] = response.data; else delete next[editing.key];
      setOverrides(next);
      // The site in this browser shows the change at once.
      setTextOverrides(i18n.language, forLanguage(next, i18n.language));
      setEditing(null);
      toast.success(response.data ? t('stx_saved') : t('stx_restored'));
    } catch (requestError) {
      toast.error(errorText(requestError, t('stx_saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Box display="flex" justifyContent="center" alignItems="center" minHeight="60vh"><CircularProgress /></Box>;

  const needed = editing ? [...new Set(LANGUAGES.flatMap(([language]) => placeholders(base[language]?.[editing.key])))] : [];

  return (
    <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
      <Typography variant="h4" gutterBottom sx={{ fontWeight: 'bold', color: 'primary.main' }}>{t('stx_title')}</Typography>
      <Alert severity="info" sx={{ mb: 3 }}>{t('stx_intro')}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }} alignItems={{ md: 'center' }}>
        <TextField label={t('stx_search')} value={search} onChange={event => setSearch(event.target.value)} sx={{ minWidth: 280 }} placeholder={t('stx_searchPlaceholder')} />
        <TextField select label={t('stx_place')} value={group} onChange={event => setGroup(event.target.value)} sx={{ minWidth: 240 }}>
          <MenuItem value="site">{t('stx_group_site')}</MenuItem>
          {GROUPS.filter(name => USED_GROUPS.has(name)).map(name => <MenuItem key={name} value={name}>{t(`stx_group_${name}`)}</MenuItem>)}
          <MenuItem value="all">{t('stx_group_all')}</MenuItem>
        </TextField>
        <FormControlLabel control={<Switch checked={editedOnly} onChange={(_event, checked) => setEditedOnly(checked)} />} label={t('stx_editedOnly')} />
        <Typography variant="body2" color="text.secondary">{t('stx_count', { count: rows.length })}</Typography>
      </Stack>

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('stx_place')}</TableCell>
              {LANGUAGES.map(([language, name]) => <TableCell key={language}>{t(name)}</TableCell>)}
              <TableCell align="right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5}>{t('stx_none')}</TableCell></TableRow>}
            {rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map(key => (
              <TableRow key={key} hover>
                <TableCell sx={{ verticalAlign: 'top', width: 170 }}>
                  <Typography variant="body2">{t(`stx_group_${TEXT_INDEX[key]}`)}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }} dir="ltr">{key}</Typography>
                  {isEdited(key) && <Chip size="small" color="primary" label={t('stx_edited')} sx={{ mt: 0.5, display: 'flex', width: 'fit-content' }} />}
                </TableCell>
                {LANGUAGES.map(([language]) => (
                  <TableCell key={language} dir={language === 'ar' ? 'rtl' : 'ltr'} sx={{ verticalAlign: 'top', fontWeight: overrides[key]?.[language] ? 600 : 400 }}>
                    {short(current(key, language)) || <Typography variant="caption" color="text.secondary">{t('stx_empty')}</Typography>}
                  </TableCell>
                ))}
                <TableCell align="right" sx={{ verticalAlign: 'top' }}>
                  {locked.has(key)
                    ? <Tooltip title={t('stx_lockedHelp')}><LockIcon fontSize="small" color="disabled" aria-label={t('stx_locked')} /></Tooltip>
                    : <Button size="small" startIcon={<EditIcon />} onClick={() => open(key)}>{t('stx_edit')}</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          component="div"
          count={rows.length}
          page={page}
          onPageChange={(_event, value) => setPage(value)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={event => { setRowsPerPage(Number(event.target.value)); setPage(0); }}
          rowsPerPageOptions={[25, 50, 100]}
        />
      </TableContainer>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t('stx_editTitle')} <Typography component="span" variant="caption" sx={{ fontFamily: 'monospace' }} dir="ltr">{editing?.key}</Typography></DialogTitle>
        {editing && (
          <DialogContent>
            {needed.length > 0 && <Alert severity="info" sx={{ mb: 2 }}>{t('stx_placeholders', { list: needed.map(name => `{{${name}}}`).join(' ') })}</Alert>}
            <Stack spacing={3} sx={{ mt: 1 }}>
              {LANGUAGES.map(([language, name]) => (
                <Box key={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={2}
                    label={t(name)}
                    value={editing.texts[language]}
                    placeholder={base[language]?.[editing.key] || ''}
                    onChange={event => setEditing(currentEdit => ({ ...currentEdit, texts: { ...currentEdit.texts, [language]: event.target.value } }))}
                    inputProps={{ maxLength: 5000 }}
                    InputLabelProps={{ shrink: true }}
                    helperText={`${t('stx_original')}: ${short(base[language]?.[editing.key], 300) || t('stx_empty')}`}
                  />
                  {editing.texts[language] && (
                    <Button size="small" onClick={() => setEditing(currentEdit => ({ ...currentEdit, texts: { ...currentEdit.texts, [language]: '' } }))}>
                      {t('stx_restoreOriginal')}
                    </Button>
                  )}
                </Box>
              ))}
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setEditing(null)}>{t('st_cancel')}</Button>
          <Button variant="contained" onClick={save} disabled={saving}>{saving ? t('st_saving') : t('st_save')}</Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
}
