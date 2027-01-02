import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  FormGroup, IconButton, Paper, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Tooltip, Typography
} from '@mui/material';
import { ContentCopy as CopyIcon, Delete as DeleteIcon, History as HistoryIcon, Autorenew as RegenerateIcon } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import adminService from '../../services/adminService';
import { API_URL } from '../../config';
import { formatDate, formatDateTime } from '../../utils/dateFormat';

const PERMISSIONS = ['certificates:verify', 'experts:verify'];
const EMPTY = { name: '', description: '', permissions: ['certificates:verify'], expiresAt: '' };
const errorText = (error, fallback) => error?.response?.data?.message || fallback;

// Keys for partners who verify certificates and experts from their own
// systems (/api/partner/v1). A key is shown once, when it is created or
// regenerated; only a hash of it is kept.
export default function PartnerApiTab() {
  const { t } = useTranslation();
  const base = `${API_URL}/api/partner/v1`;
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [revealed, setRevealed] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [usage, setUsage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await adminService.getApiKeys();
      setKeys(response.data || []);
      setError('');
    } catch (requestError) {
      setError(errorText(requestError, t('st_apiLoadFailed')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('st_copied'));
    } catch {
      toast.info(t('st_copyManually'));
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      // A key chosen to expire on a day works until the end of that day (UTC).
      const response = await adminService.createApiKey({ ...form, expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59.000Z` : null });
      setForm(null);
      setRevealed(response.data);
      load();
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async key => {
    try {
      await adminService.updateApiKey(key._id, { isActive: !key.isActive });
      load();
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    }
  };

  const runConfirmed = async () => {
    const { action, key } = confirm;
    setBusy(true);
    try {
      if (action === 'delete') {
        await adminService.deleteApiKey(key._id);
        toast.success(t('st_apiKeyDeleted'));
      } else {
        const response = await adminService.regenerateApiKey(key._id);
        setRevealed(response.data);
      }
      setConfirm(null);
      load();
    } catch (requestError) {
      setError(errorText(requestError, t('st_saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const openUsage = async key => {
    setUsage({ key, rows: null });
    try {
      const response = await adminService.getApiKeyUsage(key._id);
      setUsage({ key, rows: response.data || [] });
    } catch (requestError) {
      setUsage({ key, rows: [], error: errorText(requestError, t('st_apiLoadFailed')) });
    }
  };

  const status = key => {
    if (!key.isActive) return <Chip size="small" label={t('st_apiDisabled')} />;
    if (key.expired) return <Chip size="small" color="warning" label={t('st_apiExpired')} />;
    return <Chip size="small" color="success" label={t('st_apiActive')} />;
  };

  const example = `curl -H "Authorization: Bearer gdk_..." ${base}/certificates/CERT-XXXX`;

  return (
    <Box>
      <Alert severity="info" sx={{ mb: 2 }}>{t('st_apiIntro')}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>{t('st_apiHowTo')}</Typography>
        <Typography variant="body2" sx={{ mt: 1 }}>{t('st_apiAuthHeader')}</Typography>
        <Box component="ul" sx={{ mt: 1, mb: 1, fontFamily: 'monospace', fontSize: 13 }} dir="ltr">
          <li>GET {base}/me</li>
          <li>GET {base}/certificates/:certificateId</li>
          <li>POST {base}/certificates/verify {'{ "certificateIds": ["CERT-...", ...] }'} (≤ 50)</li>
          <li>GET {base}/consultants/:consultantId</li>
          <li>GET {base}/trainers/:trainerId</li>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }} dir="ltr">
          <Typography component="code" variant="body2" sx={{ fontFamily: 'monospace', bgcolor: 'grey.100', p: 1, borderRadius: 1, overflowX: 'auto' }}>{example}</Typography>
          <IconButton size="small" onClick={() => copy(example)} aria-label={t('st_copy')}><CopyIcon fontSize="small" /></IconButton>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t('st_apiLimits')}</Typography>
      </Paper>

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="h6">{t('st_apiKeys')}</Typography>
        <Button variant="contained" onClick={() => setForm({ ...EMPTY })}>{t('st_apiCreate')}</Button>
      </Box>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t('st_apiName')}</TableCell>
              <TableCell>{t('st_apiKey')}</TableCell>
              <TableCell>{t('st_apiPermissions')}</TableCell>
              <TableCell>{t('st_apiStatus')}</TableCell>
              <TableCell>{t('st_apiExpires')}</TableCell>
              <TableCell>{t('st_apiLastUsed')}</TableCell>
              <TableCell align="right">{t('st_apiUses')}</TableCell>
              <TableCell align="right">{t('st_actions')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!loading && keys.length === 0 && (
              <TableRow><TableCell colSpan={8}>{t('st_apiNoKeys')}</TableCell></TableRow>
            )}
            {keys.map(key => (
              <TableRow key={key._id}>
                <TableCell>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>{key.name}</Typography>
                  {key.description && <Typography variant="caption" color="text.secondary">{key.description}</Typography>}
                </TableCell>
                <TableCell dir="ltr" sx={{ fontFamily: 'monospace' }}>{key.keyPrefix}…</TableCell>
                <TableCell>{(key.permissions || []).map(permission => <Chip key={permission} size="small" sx={{ mr: 0.5 }} label={t(`st_perm_${permission.replace(':', '_')}`)} />)}</TableCell>
                <TableCell>{status(key)}</TableCell>
                <TableCell>{key.expiresAt ? formatDate(key.expiresAt, { dateOnly: true }) : t('st_apiNever')}</TableCell>
                <TableCell>{key.lastUsedAt ? formatDateTime(key.lastUsedAt) : t('st_apiNotUsed')}</TableCell>
                <TableCell align="right">{key.useCount || 0}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title={key.isActive ? t('st_apiTurnOff') : t('st_apiTurnOn')}><Switch size="small" checked={key.isActive} onChange={() => toggle(key)} /></Tooltip>
                  <Tooltip title={t('st_apiUsage')}><IconButton size="small" onClick={() => openUsage(key)}><HistoryIcon fontSize="small" /></IconButton></Tooltip>
                  <Tooltip title={t('st_apiRegenerate')}><IconButton size="small" onClick={() => setConfirm({ action: 'regenerate', key })}><RegenerateIcon fontSize="small" /></IconButton></Tooltip>
                  <Tooltip title={t('st_apiDelete')}><IconButton size="small" color="error" onClick={() => setConfirm({ action: 'delete', key })}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={Boolean(form)} onClose={() => setForm(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('st_apiCreate')}</DialogTitle>
        {form && (
          <DialogContent>
            <TextField fullWidth required margin="normal" label={t('st_apiName')} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} inputProps={{ maxLength: 100 }} helperText={t('st_apiNameHelp')} />
            <TextField fullWidth multiline minRows={2} margin="normal" label={t('st_apiDescription')} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} inputProps={{ maxLength: 500 }} />
            <Typography variant="subtitle2" sx={{ mt: 2 }}>{t('st_apiPermissions')}</Typography>
            <FormGroup>
              {PERMISSIONS.map(permission => (
                <FormControlLabel
                  key={permission}
                  label={t(`st_perm_${permission.replace(':', '_')}`)}
                  control={<Checkbox checked={form.permissions.includes(permission)} onChange={(_e, checked) => setForm({ ...form, permissions: checked ? [...form.permissions, permission] : form.permissions.filter(item => item !== permission) })} />}
                />
              ))}
            </FormGroup>
            <TextField type="date" margin="normal" label={t('st_apiExpires')} value={form.expiresAt} onChange={event => setForm({ ...form, expiresAt: event.target.value })} InputLabelProps={{ shrink: true }} helperText={t('st_apiExpiresHelp')} />
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)}>{t('st_cancel')}</Button>
          <Button variant="contained" onClick={create} disabled={busy || !form?.name?.trim() || !form?.permissions?.length}>{t('st_apiCreate')}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(revealed)} onClose={() => setRevealed(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('st_apiCopyNow')}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>{t('st_apiShownOnce')}</Alert>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }} dir="ltr">
            <TextField fullWidth value={revealed?.key || ''} InputProps={{ readOnly: true, sx: { fontFamily: 'monospace' } }} />
            <IconButton onClick={() => copy(revealed?.key || '')} aria-label={t('st_copy')}><CopyIcon /></IconButton>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setRevealed(null)}>{t('st_apiCopied')}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{confirm?.action === 'delete' ? t('st_apiDeleteTitle') : t('st_apiRegenerateTitle')}</DialogTitle>
        <DialogContent>
          <Typography>{confirm?.action === 'delete' ? t('st_apiDeleteText', { name: confirm?.key?.name }) : t('st_apiRegenerateText', { name: confirm?.key?.name })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>{t('st_cancel')}</Button>
          <Button variant="contained" color={confirm?.action === 'delete' ? 'error' : 'primary'} onClick={runConfirmed} disabled={busy}>
            {confirm?.action === 'delete' ? t('st_apiDelete') : t('st_apiRegenerate')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(usage)} onClose={() => setUsage(null)} maxWidth="md" fullWidth>
        <DialogTitle>{t('st_apiUsageOf', { name: usage?.key?.name })}</DialogTitle>
        <DialogContent>
          {usage?.error && <Alert severity="error">{usage.error}</Alert>}
          {usage?.rows && usage.rows.length === 0 && !usage.error && <Typography>{t('st_apiNoUsage')}</Typography>}
          {usage?.rows && usage.rows.length > 0 && (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('st_apiWhen')}</TableCell>
                  <TableCell>{t('st_apiRequest')}</TableCell>
                  <TableCell align="right">{t('st_apiItems')}</TableCell>
                  <TableCell align="right">{t('st_apiAnswer')}</TableCell>
                  <TableCell>{t('st_apiAddress')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {usage.rows.map((row, index) => (
                  <TableRow key={`${row.at}-${index}`}>
                    <TableCell>{formatDateTime(row.at)}</TableCell>
                    <TableCell dir="ltr" sx={{ fontFamily: 'monospace' }}>{row.method} {row.endpoint}</TableCell>
                    <TableCell align="right">{row.items}</TableCell>
                    <TableCell align="right">{row.status}</TableCell>
                    <TableCell dir="ltr">{row.ip}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setUsage(null)}>{t('st_close')}</Button></DialogActions>
      </Dialog>
    </Box>
  );
}
