import React, { useEffect, useState } from 'react';
import { Container, Typography, Grid, Paper, Stack, Chip, Alert, CircularProgress } from '@mui/material';
import { useTranslation } from 'react-i18next';
import adminService from '../services/adminService';

const money = (value, currency) => `${Number(value || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency || ''}`.trim();

export default function AdminPayments() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([adminService.getAllTransactions(), adminService.getPaymentStats()])
      .then(([list, summary]) => { setItems(list.data || []); setStats(summary.data); })
      .catch(e => setError(e.response?.data?.message || e.message))
      .finally(() => setLoading(false));
  }, []);

  const invoices = stats?.invoices || [];
  return <Container sx={{ py: 5 }}>
    <Typography variant="h3" gutterBottom>{t('consultingPayments')}</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {loading ? <CircularProgress aria-label={t('loading')} /> : <>
      {!error && !items.length && !invoices.length && <Alert severity="info" sx={{ my: 2 }}>{t('noConsultingPayments')}</Alert>}
      <Grid container spacing={2}>
        {invoices.map(x => <Grid item xs={12} md={4} key={x._id}>
          <Paper sx={{ p: 3 }}>
            <Typography color="text.secondary">{x._id}</Typography>
            <Typography variant="h5">{t('paymentsPaid', { amount: money(x.paid, x._id) })}</Typography>
            <Typography>{t('paymentsDue', { amount: money((x.invoiced || 0) - (x.paid || 0), x._id), overdue: x.overdue || 0 })}</Typography>
          </Paper>
        </Grid>)}
      </Grid>
      <Stack spacing={2} sx={{ mt: 3 }}>
        {items.map(x => <Paper key={x._id} sx={{ p: 3 }}>
          <Typography variant="h6">{x.paymentNumber}</Typography>
          <Typography>{x.client?.name || t('requestClient')} · {x.project?.projectNumber || '—'} · {x.invoice?.invoiceNumber || '—'}</Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
            <Chip label={t(`paymentStatus_${x.status}`, { defaultValue: x.status })} />
            <Chip label={money(x.amount, x.currency)} />
            <Chip label={t(`paymentGateway_${x.gateway}`, { defaultValue: x.gateway })} />
          </Stack>
        </Paper>)}
      </Stack>
    </>}
  </Container>;
}
