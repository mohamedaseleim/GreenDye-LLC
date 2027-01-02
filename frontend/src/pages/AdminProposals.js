import { getAccessToken } from '../services/tokenStore';
import React, { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import { Container, Typography, Paper, Stack, TextField, Button, Alert, MenuItem, Chip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useSiteSettings } from '../contexts/SiteSettingsContext';

const BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const cfg = () => ({ headers: { Authorization: `Bearer ${getAccessToken()}` } });
// The currencies the site prices and invoices in; Settings > Localization
// chooses which of them are offered, and the default one.
export const CURRENCIES = ['USD', 'EUR', 'EGP', 'SAR', 'AED', 'GBP'];
const EMPTY = { consultationRequest: '', title: '', executiveSummary: '', methodology: '', subtotal: '', taxRate: '0', discount: '0', currency: 'USD' };
const message = e => e.response?.data?.message || e.message;

export default function AdminProposals() {
  const { t } = useTranslation();
  const { localization } = useSiteSettings();
  const currencies = CURRENCIES.filter(code => (localization.availableCurrencies || CURRENCIES).includes(code));
  const emptyForm = () => ({ ...EMPTY, currency: localization.defaultCurrency || 'USD' });
  const [items, setItems] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [currencyPicked, setCurrencyPicked] = useState(false);
  const set = key => e => {
    if (key === 'currency') setCurrencyPicked(true);
    setForm({ ...form, [key]: e.target.value });
  };
  // The settings can arrive after the page: the default currency follows
  // them until the administrator picks one.
  const defaultCurrency = localization.defaultCurrency || 'USD';
  useEffect(() => {
    if (!currencyPicked) setForm(current => ({ ...current, currency: defaultCurrency }));
  }, [defaultCurrency, currencyPicked]);

  const load = () => Promise.all([
    apiClient.get(`${BASE}/api/consulting-operations/proposals`, cfg()),
    apiClient.get(`${BASE}/api/consulting/admin/requests`, cfg())
  ]).then(([a, b]) => { setItems(a.data.data || []); setRequests(b.data.data || []); })
    .catch(e => setError(message(e)))
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const create = async e => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post(`${BASE}/api/consulting-operations/proposals`, {
        consultationRequest: form.consultationRequest,
        title: form.title,
        executiveSummary: form.executiveSummary,
        methodology: form.methodology,
        scope: [],
        deliverables: [],
        pricing: { subtotal: Number(form.subtotal), taxRate: Number(form.taxRate || 0), discount: Number(form.discount || 0), currency: form.currency },
        paymentTerms: []
      }, cfg());
      setError('');
      setForm({ ...form, title: '', executiveSummary: '', methodology: '', subtotal: '' });
      load();
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  };
  const send = async id => {
    try {
      await apiClient.post(`${BASE}/api/consulting-operations/proposals/${id}/send`, {}, cfg());
      setError('');
      load();
    } catch (err) {
      setError(message(err));
    }
  };

  return <Container sx={{ py: 5 }}>
    <Typography variant="h3">{t('technicalFinancialProposals')}</Typography>
    {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
    <Paper component="form" onSubmit={create} sx={{ p: 3, my: 3 }}>
      <Typography variant="h5">{t('newProposal')}</Typography>
      {!loading && !requests.length && <Alert severity="info" sx={{ mt: 2 }}>{t('proposalNeedsRequest')}</Alert>}
      <Stack spacing={2} sx={{ mt: 2 }}>
        <TextField select label={t('proposalRequest')} required value={form.consultationRequest} onChange={set('consultationRequest')}>
          {requests.map(r => <MenuItem key={r._id} value={r._id}>{r.requestNumber} · {r.title}</MenuItem>)}
        </TextField>
        <TextField label={t('proposalTitle')} required value={form.title} onChange={set('title')} />
        <TextField label={t('proposalSummary')} multiline rows={3} value={form.executiveSummary} onChange={set('executiveSummary')} />
        <TextField label={t('proposalMethodology')} multiline rows={3} value={form.methodology} onChange={set('methodology')} />
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField label={t('proposalSubtotal')} type="number" required inputProps={{ min: 0, step: '0.01' }} value={form.subtotal} onChange={set('subtotal')} />
          <TextField label={t('proposalTaxRate')} type="number" inputProps={{ min: 0, max: 100, step: '0.01' }} value={form.taxRate} onChange={set('taxRate')} />
          <TextField label={t('proposalDiscount')} type="number" inputProps={{ min: 0, step: '0.01' }} value={form.discount} onChange={set('discount')} />
          <TextField select label={t('proposalCurrency')} value={form.currency} onChange={set('currency')} sx={{ minWidth: 120 }}>
            {(currencies.includes(form.currency) ? currencies : [...currencies, form.currency]).map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}
          </TextField>
        </Stack>
        <Button type="submit" variant="contained" disabled={saving || !requests.length}>{t('saveProposal')}</Button>
      </Stack>
    </Paper>
    {loading && <Typography>{t('loading')}</Typography>}
    {!loading && !items.length && <Alert severity="info">{t('noProposals')}</Alert>}
    <Stack spacing={2}>
      {items.map(x => <Paper key={x._id} sx={{ p: 3 }}>
        <Typography variant="h6">{x.title}</Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip label={t(`proposalStatus_${x.status}`, { defaultValue: x.status })} />
          <Typography>{x.pricing?.total} {x.pricing?.currency}</Typography>
          {x.status === 'draft' && <Button onClick={() => send(x._id)}>{t('reviewAndSend')}</Button>}
        </Stack>
      </Paper>)}
    </Stack>
  </Container>;
}
