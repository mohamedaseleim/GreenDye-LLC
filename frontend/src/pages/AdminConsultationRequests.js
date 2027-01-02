import { getAccessToken } from '../services/tokenStore';
import React, { useEffect, useState } from 'react';
import SanctionsScreeningCard from '../components/SanctionsScreeningCard';
import apiClient from '../services/apiClient';
import { Container, Typography, Paper, Stack, Chip, Select, MenuItem, Alert, Button, Box } from '@mui/material';
import { useTranslation } from 'react-i18next';

const BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const config = () => ({ headers: { Authorization: `Bearer ${getAccessToken()}` } });
const STATUSES = ['submitted', 'under_review', 'more_information_required', 'assigned', 'proposal_sent', 'awaiting_client', 'contracting', 'active', 'final_review', 'completed', 'rejected', 'cancelled', 'on_hold', 'disputed'];

// The client's name and, for organizations, the organization's name to search.
export const clientNames = request => [
  request.client?.name ? { name: request.client.name, role: 'person' } : null,
  request.organizationName ? { name: request.organizationName, role: 'entity' } : null
].filter(Boolean);

export default function AdminConsultationRequests() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [screeningFor, setScreeningFor] = useState(null);
  const load = async () => {
    try {
      const r = await apiClient.get(`${BASE_URL}/api/consulting/admin/requests`, config());
      setItems(r.data.data || []);
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load requests');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);
  const update = async (id, status) => {
    try {
      await apiClient.put(`${BASE_URL}/api/consulting/admin/requests/${id}/status`, { status }, config());
      setError('');
      load();
    } catch (e) {
      setError(e.response?.data?.message || e.message);
    }
  };

  return <Container sx={{ py: 5 }}>
    <Typography variant="h3">{t('consultationRequests')}</Typography>
    {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
    {loading && <Typography sx={{ my: 3 }}>{t('loading')}</Typography>}
    {!loading && !error && !items.length && <Alert severity="info" sx={{ my: 3 }}>{t('noConsultationRequests')}</Alert>}
    <Stack spacing={2} sx={{ mt: 3 }}>
      {items.map(x => <Paper key={x._id} sx={{ p: 3 }}>
        <Typography variant="h6">{x.title}</Typography>
        <Typography>{x.requestNumber} · {x.client?.name || x.organizationName || t('requestClient')}</Typography>
        <Typography sx={{ my: 1 }}>{x.challenge}</Typography>
        <Stack direction="row" spacing={2} alignItems="center">
          <Chip label={t(x.clientType, { defaultValue: x.clientType })} />
          <Select size="small" value={x.status} onChange={e => update(x._id, e.target.value)} inputProps={{ 'aria-label': t('requestStatusLabel') }}>
            {[...new Set([x.status, ...STATUSES])].map(s => <MenuItem key={s} value={s}>{t(`workStatus_${s}`, { defaultValue: s })}</MenuItem>)}
          </Select>
          {x.client?._id && <Button size="small" onClick={() => setScreeningFor(screeningFor === x._id ? null : x._id)}>{t('sanctionsScreening')}</Button>}
        </Stack>
        {screeningFor === x._id && x.client?._id && <Box sx={{ mt: 2 }}>
          <SanctionsScreeningCard subjectType="client" subjectId={x.client._id} defaultNames={clientNames(x)} />
        </Box>}
      </Paper>)}
    </Stack>
  </Container>;
}
