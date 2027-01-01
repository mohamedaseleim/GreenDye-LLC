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
import { countryName } from '../utils/countries';

const STATUSES = ['new', 'under_review', 'interview', 'accepted', 'rejected'];

// The same steps as backend/utils/networkApplication.js.
export const NEXT_STATUSES = {
  new: ['under_review', 'rejected'],
  under_review: ['interview', 'accepted', 'rejected'],
  interview: ['accepted', 'rejected'],
  accepted: ['rejected'],
  rejected: ['under_review']
};

const STATUS_LABELS = {
  new: 'New',
  under_review: 'Under review',
  interview: 'Interview',
  accepted: 'Accepted',
  rejected: 'Rejected'
};
const STATUS_COLORS = { new: 'info', under_review: 'warning', interview: 'secondary', accepted: 'success', rejected: 'default' };
const TYPE_LABELS = { trainer: 'Trainer', consultant: 'Consultant', both: 'Trainer and consultant' };
// Where the accreditation continues after the profile is created.
export const ACCREDIT_NEXT = {
  trainer: 'Continue the accreditation from the Trainers page.',
  consultant: 'Continue the accreditation from the Consultants page.',
  both: 'Continue the accreditation from the Trainers page (trainer profile) and the Consultants page (consultant profile).'
};
const DELIVERY_LABELS = { remote: 'Remote', onsite: 'On site', both: 'Remote and on site' };
const DECLARATION_LABELS = {
  accurate: 'Information is accurate and complete',
  verificationConsent: 'Agrees to verification and sanctions screening',
  sanctionsDeclaration: 'Not on a U.S. sanctions list; not resident in an excluded country',
  codeOfConduct: 'Will follow the code of conduct',
  privacy: 'Agrees to the privacy policy'
};

const formatDate = value => (value ? new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const formatSize = bytes => `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`;
const errorText = error => error?.response?.data?.message || error?.message || 'Something went wrong';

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

function ApplicationDialog({ id, onClose, onChanged }) {
  const [application, setApplication] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await adminService.getNetworkApplication(id);
      setApplication(response.data);
      setNextStatus('');
    } catch (loadError) {
      setError(errorText(loadError));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async (work, success) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await work();
      if (result?.data) setApplication(result.data);
      if (success) setMessage(typeof success === 'function' ? success(result) : success);
      onChanged();
      return result;
    } catch (actionError) {
      setError(errorText(actionError));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveStatus = () => act(
    () => adminService.updateNetworkApplicationStatus(id, nextStatus, statusNote),
    `Status changed to ${STATUS_LABELS[nextStatus]}.`
  ).then(result => { if (result) { setNextStatus(''); setStatusNote(''); load(); } });

  const addNote = () => act(() => adminService.addNetworkApplicationNote(id, note), 'Note added.')
    .then(result => { if (result) setNote(''); });

  const convert = () => act(
    () => adminService.convertNetworkApplication(id),
    result => [
      'Network profile created with status "under review".',
      result.newAccount ? 'A new account was created and a 72-hour password link was emailed.' : 'The profile was linked to the existing account with this email.',
      result.emailSent ? '' : 'The email could not be sent: tell the applicant to use "Forgot password".',
      `After the pilot assignment: ${(ACCREDIT_NEXT[application?.applicationType] || ACCREDIT_NEXT.both).replace(/^Continue/, 'continue')}`
    ].filter(Boolean).join(' ')
  );

  const remove = async () => {
    const result = await act(() => adminService.deleteNetworkApplication(id));
    if (result) onClose();
  };

  const download = async file => {
    try {
      const blob = await adminService.downloadNetworkApplicationFile(id, file._id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.originalName || 'document';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(errorText(downloadError));
    }
  };

  const a = application;
  const converted = Boolean(a?.converted?.at);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" scroll="paper">
      <DialogTitle>
        {a ? <>{a.fullName} · <span dir="ltr">{a.applicationNumber}</span> <StatusChip status={a.status} /></> : 'Application'}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
        {!a && !error && <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress /></Box>}
        {a && (
          <Stack spacing={3}>
            <Box>
              <Typography variant="h6" gutterBottom>Personal details</Typography>
              <Grid container spacing={2}>
                <Field label="Email"><Link href={`mailto:${a.email}`}>{a.email}</Link></Field>
                <Field label="Phone"><span dir="ltr">{a.phone}</span></Field>
                <Field label="Country and city">{`${countryName(a.countryOfResidence)} · ${a.city}`}</Field>
                <Field label="LinkedIn">{a.linkedinUrl && <Link href={a.linkedinUrl} target="_blank" rel="noopener noreferrer">{a.linkedinUrl}</Link>}</Field>
                <Field label="Form language">{a.preferredLanguage}</Field>
                <Field label="Submitted">{formatDate(a.createdAt)}</Field>
              </Grid>
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Professional profile</Typography>
              <Grid container spacing={2}>
                <Field label="Applying as">{TYPE_LABELS[a.applicationType]}</Field>
                <Field label="Professional title">{a.professionalTitle}</Field>
                <Field label="Highest qualification">{a.highestQualification}</Field>
                <Field label="Specialization">{a.specialization}</Field>
                <Field label="Years of experience">{a.yearsOfExperience}</Field>
                <Field label="Services">{(a.services || []).join(', ')}</Field>
                <Field label="Sectors">{(a.sectors || []).join(', ')}</Field>
                <Field label="Languages">{(a.languages || []).map(item => `${languageName(item.language)} (${item.level})`).join(', ')}</Field>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary" component="div">Summary</Typography>
                  <Typography sx={{ whiteSpace: 'pre-wrap' }} dir="auto">{a.bio}</Typography>
                </Grid>
              </Grid>
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Coverage and delivery</Typography>
              <Grid container spacing={2}>
                <Field label="Countries">{(a.coverageCountries || []).map(code => countryName(code)).join(', ')}</Field>
                <Field label="Delivery">{DELIVERY_LABELS[a.deliveryMode]}</Field>
                <Field label="Days per month">{a.availableDaysPerMonth}</Field>
                <Field label="Expected rate">{a.expectedRate?.amount ? `$${a.expectedRate.amount} per ${a.expectedRate.unit}` : ''}</Field>
              </Grid>
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Documents</Typography>
              <Stack spacing={1}>
                {[a.cv && { ...a.cv, label: 'CV' }, ...(a.certificates || []).map((file, index) => ({ ...file, label: `Certificate ${index + 1}` }))]
                  .filter(Boolean)
                  .map(file => (
                    <Stack key={file._id} direction="row" spacing={2} alignItems="center">
                      <Typography sx={{ flex: 1 }} dir="auto">{file.label}: {file.originalName} ({formatSize(file.size)})</Typography>
                      <Button size="small" onClick={() => download(file)}>Download</Button>
                    </Stack>
                  ))}
              </Stack>
              <Typography variant="subtitle2" sx={{ mt: 2 }}>References</Typography>
              {(a.references || []).map(item => (
                <Typography key={item.email}>{item.name} · {item.organization} · <Link href={`mailto:${item.email}`}>{item.email}</Link></Typography>
              ))}
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Declarations (version {a.declarationsVersion})</Typography>
              {Object.entries(DECLARATION_LABELS).map(([key, label]) => (
                <Typography key={key} variant="body2">{a.declarations?.[key] ? '✓' : '✗'} {label}</Typography>
              ))}
              <Typography variant="caption" color="text.secondary">Accepted on {formatDate(a.declaredAt)}</Typography>
            </Box>
            <Divider />
            <Box>
              <Typography variant="h6" gutterBottom>Review</Typography>
              {converted ? (
                <Alert severity="info">Profile created on {formatDate(a.converted.at)}. {ACCREDIT_NEXT[a.applicationType]}</Alert>
              ) : (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
                  <TextField select size="small" label="Move to" value={nextStatus} onChange={e => setNextStatus(e.target.value)} sx={{ minWidth: 180 }}>
                    {(NEXT_STATUSES[a.status] || []).map(status => <MenuItem key={status} value={status}>{STATUS_LABELS[status]}</MenuItem>)}
                  </TextField>
                  <TextField size="small" fullWidth label="Reason or note (internal)" value={statusNote} onChange={e => setStatusNote(e.target.value)} inputProps={{ maxLength: 2000 }} />
                  <Button variant="contained" disabled={!nextStatus || busy} onClick={saveStatus}>Save</Button>
                </Stack>
              )}
              {nextStatus === 'rejected' && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Rejected applications and their files are deleted automatically after 12 months.</Typography>}
              {a.status === 'accepted' && !converted && (
                <Box sx={{ mt: 2 }}>
                  <Button variant="outlined" color="success" disabled={busy} onClick={convert}>Create network profile</Button>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    Creates the {TYPE_LABELS[a.applicationType].toLowerCase()} profile with status &quot;under review&quot; and emails the applicant a link to set their password.
                  </Typography>
                </Box>
              )}
              {(a.statusHistory || []).length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="subtitle2">History</Typography>
                  {a.statusHistory.map((item, index) => (
                    <Typography key={index} variant="body2" color="text.secondary">
                      {formatDate(item.at)} · {item.from ? `${STATUS_LABELS[item.from]} → ` : ''}{STATUS_LABELS[item.to]}
                      {item.by?.name ? ` · ${item.by.name}` : ''}{item.note ? ` · ${item.note}` : ''}
                    </Typography>
                  ))}
                </Box>
              )}
            </Box>
            <Box>
              <Typography variant="h6" gutterBottom>Internal notes</Typography>
              {(a.notes || []).map(item => (
                <Paper key={item._id} variant="outlined" sx={{ p: 1.5, mb: 1 }}>
                  <Typography variant="caption" color="text.secondary">{formatDate(item.at)}{item.by?.name ? ` · ${item.by.name}` : ''}</Typography>
                  <Typography sx={{ whiteSpace: 'pre-wrap' }} dir="auto">{item.text}</Typography>
                </Paper>
              ))}
              <Stack direction="row" spacing={2} alignItems="flex-start">
                <TextField size="small" fullWidth multiline label="Add a note" value={note} onChange={e => setNote(e.target.value)} inputProps={{ maxLength: 2000 }} />
                <Button disabled={!note.trim() || busy} onClick={addNote}>Add</Button>
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between' }}>
        {confirmDelete ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="body2" color="error">Delete this application and its files permanently?</Typography>
            <Button color="error" variant="contained" size="small" disabled={busy} onClick={remove}>Delete</Button>
            <Button size="small" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </Stack>
        ) : (
          <Button color="error" disabled={!a || busy} onClick={() => setConfirmDelete(true)}>Delete application</Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function AdminNetworkApplications() {
  const [filters, setFilters] = useState({ status: '', type: '', search: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ data: [], pages: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      Object.entries(filters).forEach(([key, value]) => { if (value) params[key] = value; });
      setData(await adminService.getNetworkApplications(params));
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const setFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(1);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" component="h1" gutterBottom>Network applications</Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Applications from the public &quot;Join our network&quot; form. Review them in order: under review, interview, then accepted or rejected.
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <TextField select size="small" label="Status" value={filters.status} onChange={e => setFilter('status', e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">All</MenuItem>
          {STATUSES.map(status => <MenuItem key={status} value={status}>{STATUS_LABELS[status]}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Applying as" value={filters.type} onChange={e => setFilter('type', e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">All</MenuItem>
          {Object.entries(TYPE_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </TextField>
        <TextField size="small" fullWidth label="Search name, email, number or title" value={filters.search} onChange={e => setFilter('search', e.target.value)} />
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Number</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Applying as</TableCell>
              <TableCell>Country</TableCell>
              <TableCell>Title</TableCell>
              <TableCell align="right">Years</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Submitted</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && <TableRow><TableCell colSpan={9} align="center"><CircularProgress size={24} /></TableCell></TableRow>}
            {!loading && data.data.length === 0 && (
              <TableRow><TableCell colSpan={9} align="center">No applications yet.</TableCell></TableRow>
            )}
            {!loading && data.data.map(item => (
              <TableRow key={item._id} hover>
                <TableCell dir="ltr">{item.applicationNumber}</TableCell>
                <TableCell>{item.fullName}<Typography variant="caption" display="block" color="text.secondary">{item.email}</Typography></TableCell>
                <TableCell>{TYPE_LABELS[item.applicationType]}</TableCell>
                <TableCell>{countryName(item.countryOfResidence)}</TableCell>
                <TableCell>{item.professionalTitle}</TableCell>
                <TableCell align="right">{item.yearsOfExperience}</TableCell>
                <TableCell><StatusChip status={item.status} />{item.converted?.at && <Chip size="small" variant="outlined" label="Profile" sx={{ ml: 0.5 }} />}</TableCell>
                <TableCell>{formatDate(item.createdAt)}</TableCell>
                <TableCell><Button size="small" onClick={() => setOpenId(item._id)}>Open</Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {data.pages > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
          <Pagination count={data.pages} page={page} onChange={(_e, value) => setPage(value)} />
        </Box>
      )}

      {openId && <ApplicationDialog id={openId} onClose={() => { setOpenId(null); load(); }} onChanged={() => {}} />}
    </Container>
  );
}
