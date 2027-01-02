import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  Link,
  MenuItem,
  Pagination,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography
} from '@mui/material';
import adminService from '../services/adminService';
import SanctionsScreeningCard from '../components/SanctionsScreeningCard';
import { countryName } from '../utils/countries';
import { formatDate as formatDay, formatDateTime as formatDayAndTime } from '../utils/dateFormat';

const STATUSES = ['pending', 'under_review', 'verified', 'rejected', 'suspended', 'expired', 'revoked'];
const STATUS_LABELS = {
  pending: 'Pending',
  under_review: 'Under review',
  verified: 'Accredited',
  rejected: 'Rejected',
  suspended: 'Suspended',
  expired: 'Expired',
  revoked: 'Revoked'
};
const STATUS_COLORS = {
  pending: 'default',
  under_review: 'warning',
  verified: 'success',
  rejected: 'default',
  suspended: 'error',
  expired: 'error',
  revoked: 'error'
};

// The same rules as backend/controllers/adminConsultantController.js.
export const ACTIONS = {
  approve: ['pending', 'under_review', 'rejected', 'suspended', 'expired'],
  reject: ['pending', 'under_review'],
  suspend: ['verified']
};
const ACTION_LABELS = { approve: 'Approve and accredit', reject: 'Reject', suspend: 'Suspend' };
const ACTION_COLORS = { approve: 'success', reject: 'inherit', suspend: 'error' };
export const actionsFor = status => Object.keys(ACTIONS).filter(action => ACTIONS[action].includes(status));

const DELIVERY_LABELS = { remote: 'Remote', onsite: 'On site', hybrid: 'Hybrid' };
// Accreditation dates are calendar dates; history entries are moments.
const formatDate = value => (value ? formatDay(value, { dateOnly: true }) : '');
const formatDateTime = value => (value ? formatDayAndTime(value) : '');
const errorText = error => error?.response?.data?.message || error?.message || 'Something went wrong';
const localized = value => (value && typeof value === 'object' ? value.en || value.ar || value.fr || '' : value || '');
const languageName = code => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
};

const StatusChip = ({ status }) => (
  <Chip size="small" label={STATUS_LABELS[status] || status} color={STATUS_COLORS[status] || 'default'} />
);

const Field = ({ label, children }) => (
  <Grid item xs={12} sm={6}>
    <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
    <Typography component="div" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{children || '—'}</Typography>
  </Grid>
);

const ConsultantDialog = ({ id, onClose, onChanged }) => {
  const [consultant, setConsultant] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getConsultant(id);
      setConsultant(res.data);
    } catch (err) {
      setError(errorText(err));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async action => {
    if (action !== 'approve' && !note.trim()) {
      setError('Write the reason in the note first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const call = { approve: adminService.approveConsultant, reject: adminService.rejectConsultant, suspend: adminService.suspendConsultant }[action];
      await call(id, note.trim());
      setNote('');
      await load();
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const c = consultant;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" scroll="paper">
      <DialogTitle>
        {c ? (
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <span>{c.fullName} · {c.consultantId}</span>
            <StatusChip status={c.verificationStatus} />
          </Stack>
        ) : 'Consultant'}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!c && !error && <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress /></Box>}
        {c && (
          <>
            <Typography variant="h6" gutterBottom>Profile</Typography>
            <Grid container spacing={2}>
              <Field label="Account">{c.user ? `${c.user.name} · ${c.user.email}` : ''}</Field>
              <Field label="Roles">{c.user ? [c.user.role, ...(c.user.roles || [])].filter((r, i, all) => r && all.indexOf(r) === i).join(', ') : ''}</Field>
              <Field label="Professional title">{localized(c.professionalTitle)}</Field>
              <Field label="Years of experience">{String(c.yearsOfExperience ?? '')}</Field>
              <Field label="Expertise">{(c.expertise || []).join(', ')}</Field>
              <Field label="Sectors">{(c.industries || []).join(', ')}</Field>
              <Field label="Countries">{(c.countries || []).map(code => countryName(code)).join(', ')}</Field>
              <Field label="Languages">{(c.languages || []).map(l => `${languageName(l.language)}${l.proficiency ? ` (${l.proficiency})` : ''}`).join(', ')}</Field>
              <Field label="Delivery">{(c.deliveryModes || []).map(m => DELIVERY_LABELS[m] || m).join(', ')}</Field>
              <Grid item xs={12}>
                <Typography variant="caption" color="text.secondary" component="div">Summary</Typography>
                <Typography sx={{ whiteSpace: 'pre-wrap' }}>{localized(c.bio) || '—'}</Typography>
              </Grid>
            </Grid>

            <Divider sx={{ my: 2 }} />
            <Typography variant="h6" gutterBottom>Accreditation</Typography>
            <Grid container spacing={2}>
              <Field label="Accreditation number">{c.accreditationNumber}</Field>
              <Field label="Valid">{c.accreditationIssueDate ? `${formatDate(c.accreditationIssueDate)} – ${formatDate(c.accreditationExpiryDate)}` : ''}</Field>
              <Field label="Public verification page">
                {c.isPublic && c.verificationUrl ? <Link href={c.verificationUrl} target="_blank" rel="noopener">{c.verificationUrl}</Link> : 'Not public'}
              </Field>
              {c.qrCode && (
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary" component="div">QR code</Typography>
                  <Box component="img" src={c.qrCode} alt={`QR code for ${c.consultantId}`} sx={{ width: 120, height: 120 }} />
                </Grid>
              )}
            </Grid>

            <Divider sx={{ my: 2 }} />
            <SanctionsScreeningCard subjectType="consultant" subjectId={c._id} defaultNames={[{ name: c.fullName, role: 'person' }]} />

            <Divider sx={{ my: 2 }} />
            <Typography variant="h6" gutterBottom>Review</Typography>
            {actionsFor(c.verificationStatus).length === 0 ? (
              <Typography color="text.secondary">No action is available for a {STATUS_LABELS[c.verificationStatus]?.toLowerCase() || c.verificationStatus} consultant.</Typography>
            ) : (
              <>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  Approving issues an accreditation number valid for one year, publishes the verification page with a QR code, and gives the account the consultant role. Suspending keeps the page public with the status "suspended" and removes the role. A reason is required to reject or suspend.
                </Typography>
                <TextField
                  label="Note (internal)"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  fullWidth
                  multiline
                  minRows={2}
                  inputProps={{ maxLength: 2000 }}
                  sx={{ mb: 1 }}
                />
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  {actionsFor(c.verificationStatus).map(action => (
                    <Button key={action} variant="contained" color={ACTION_COLORS[action]} disabled={busy} onClick={() => act(action)}>
                      {ACTION_LABELS[action]}
                    </Button>
                  ))}
                </Stack>
              </>
            )}

            {(c.statusHistory || []).length > 0 && (
              <>
                <Divider sx={{ my: 2 }} />
                <Typography variant="h6" gutterBottom>History</Typography>
                {[...c.statusHistory].reverse().map((item, index) => (
                  <Typography key={index} variant="body2" sx={{ mb: 0.5 }}>
                    {formatDateTime(item.at)} · {STATUS_LABELS[item.status] || item.status}
                    {item.by?.name ? ` · ${item.by.name}` : ''}
                    {item.note ? ` — ${item.note}` : ''}
                  </Typography>
                ))}
              </>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};

export default function AdminConsultants() {
  const [rows, setRows] = useState([]);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (status) params.status = status;
      if (search.trim()) params.search = search.trim();
      const res = await adminService.getConsultants(params);
      setRows(res.data || []);
      setPages(res.pagination?.pages || 1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => { load(); }, [load]);

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" gutterBottom>Consultants</Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Consultant profiles created from accepted network applications. Approve a consultant after the pilot assignment to accredit them.
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select label="Status" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} sx={{ minWidth: 180 }}>
          <MenuItem value="">All</MenuItem>
          {STATUSES.map(s => <MenuItem key={s} value={s}>{STATUS_LABELS[s]}</MenuItem>)}
        </TextField>
        <TextField label="Search name, ID or accreditation number" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} fullWidth />
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Consultant ID</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Expertise</TableCell>
              <TableCell>Countries</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Accredited until</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={7} align="center"><CircularProgress size={24} /></TableCell></TableRow>
            )}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} align="center">No consultants yet.</TableCell></TableRow>
            )}
            {!loading && rows.map(row => (
              <TableRow key={row._id} hover>
                <TableCell>{row.consultantId}</TableCell>
                <TableCell>
                  {row.fullName}
                  {row.user?.email && <Typography variant="caption" color="text.secondary" component="div">{row.user.email}</Typography>}
                </TableCell>
                <TableCell>{(row.expertise || []).slice(0, 2).join(', ')}</TableCell>
                <TableCell>{(row.countries || []).map(code => countryName(code)).join(', ')}</TableCell>
                <TableCell><StatusChip status={row.verificationStatus} /></TableCell>
                <TableCell>{formatDate(row.accreditationExpiryDate)}</TableCell>
                <TableCell align="right"><Button size="small" onClick={() => setOpenId(row._id)}>Open</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {pages > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
          <Pagination count={pages} page={page} onChange={(e, value) => setPage(value)} />
        </Box>
      )}

      {openId && <ConsultantDialog id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </Container>
  );
}
