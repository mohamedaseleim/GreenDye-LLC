// Sanctions screening of one trainer, consultant or client: the latest
// result, the form to record a new screening, and the earlier records.
// Records cannot be edited: a mistake is corrected by a new screening.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  FormControlLabel,
  FormLabel,
  Link,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import adminService from '../services/adminService';

export const CSL_SEARCH_URL = 'https://www.trade.gov/data-visualization/csl-search';
export const RESULT_LABELS = { no_match: 'No match', cleared: 'Possible match cleared', match: 'Confirmed match', possible_match: 'Possible match found by the daily check' };
// The results an administrator can record (possible_match comes only from the daily check).
const MANUAL_RESULTS = ['no_match', 'cleared', 'match'];
export const ROLE_LABELS = { person: 'Person', alias: 'Other name', entity: 'Organization', owner: 'Owner (25% or more)' };
const ACCEPTED = 'application/pdf,image/jpeg,image/png';
const MAX_BYTES = 5 * 1024 * 1024;

const formatDate = value => (value
  ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  : '');
const formatDateTime = value => (value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '');
const errorText = err => err?.response?.data?.message || err?.message || 'Something went wrong';

// What the latest screening means for approval or signature.
export const statusText = status => {
  if (!status || status.code === 'SCREENING_REQUIRED') return { label: 'Not screened', color: 'default' };
  if (status.code === 'SCREENING_MATCH') return { label: 'Confirmed match: do not go ahead', color: 'error' };
  if (status.code === 'SCREENING_EXPIRED') return { label: `Older than ${status.validDays || 30} days: screen again`, color: 'warning' };
  if (status.code === 'SCREENING_REVIEW') return { label: 'Possible match: review it', color: 'warning' };
  return { label: `Clear until ${formatDate(status.validUntil)}`, color: 'success' };
};

const blankForm = names => ({
  names: (names && names.length ? names : [{ name: '', role: 'person' }]).map(item => ({ role: 'person', ownershipPercent: '', ...item })),
  result: '',
  clearedReason: '',
  notes: '',
  file: null
});

const SanctionsScreeningCard = ({ subjectType, subjectId, defaultNames = [] }) => {
  const [records, setRecords] = useState(null);
  const [status, setStatus] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => blankForm(defaultNames));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    if (!subjectId) return;
    setError('');
    try {
      const res = await adminService.getScreenings(subjectType, subjectId);
      setRecords(res.data || []);
      setStatus(res.status || null);
      setPagination(res.pagination || null);
    } catch (err) {
      setError(errorText(err));
      setRecords(current => current || []);
    }
  }, [subjectType, subjectId]);

  // Older records, a page at a time.
  const loadOlder = async () => {
    setError('');
    try {
      const res = await adminService.getScreenings(subjectType, subjectId, (pagination?.page || 1) + 1);
      setRecords(current => [...(current || []), ...(res.data || [])]);
      setPagination(res.pagination || null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  useEffect(() => { load(); }, [load]);

  const setName = (index, changes) => setForm(current => ({
    ...current,
    names: current.names.map((item, i) => (i === index ? { ...item, ...changes } : item))
  }));
  const addName = () => setForm(current => ({ ...current, names: [...current.names, { name: '', role: 'alias', ownershipPercent: '' }] }));
  const removeName = index => setForm(current => ({ ...current, names: current.names.filter((_, i) => i !== index) }));

  const startForm = () => {
    setForm(blankForm(defaultNames));
    setSaved('');
    setError('');
    setOpen(true);
  };

  const submit = async event => {
    event.preventDefault();
    const names = form.names
      .map(item => ({ ...item, name: item.name.trim() }))
      .filter(item => item.name)
      .map(({ name, role, ownershipPercent }) => ({
        name,
        role,
        ...(role === 'owner' && ownershipPercent !== '' ? { ownershipPercent: Number(ownershipPercent) } : {})
      }));
    if (!names.length) return setError('Enter at least one name that you searched.');
    if (!form.result) return setError('Choose the result of the search.');
    if (form.result === 'cleared' && !form.clearedReason.trim()) return setError('Explain why the possible match is not this person.');
    if (form.file && form.file.size > MAX_BYTES) return setError('The evidence file must be 5 MB or smaller.');

    const body = new FormData();
    body.append('subjectType', subjectType);
    body.append('subject', subjectId);
    body.append('names', JSON.stringify(names));
    body.append('result', form.result);
    if (form.result === 'cleared') body.append('clearedReason', form.clearedReason.trim());
    if (form.notes.trim()) body.append('notes', form.notes.trim());
    if (form.file) body.append('evidence', form.file);

    setBusy(true);
    setError('');
    let created;
    try {
      created = await adminService.createScreening(body);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
      return undefined;
    }
    // Show the new result at once, so a failed refresh cannot leave an old
    // clearance on screen.
    if (created?.status) setStatus(created.status);
    if (created?.data) setRecords(current => [created.data, ...(current || [])]);
    setOpen(false);
    setSaved('Screening recorded.');
    setBusy(false);
    await load();
    return undefined;
  };

  const download = async record => {
    try {
      const blob = await adminService.downloadScreeningEvidence(record._id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = record.evidence?.originalName || 'screening-evidence';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const shown = statusText(status);
  return (
    <Box data-testid="sanctions-screening">
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 1 }}>
        <Typography variant="h6">Sanctions screening</Typography>
        {records && <Chip size="small" color={shown.color} label={shown.label} />}
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Search each name on the{' '}
        <Link href={CSL_SEARCH_URL} target="_blank" rel="noopener">Consolidated Screening List</Link>
        , then record the result here. Approval and the company's signature need a screening from the last {status?.validDays || 30} days without a confirmed match.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {saved && <Alert severity="success" sx={{ mb: 1 }}>{saved}</Alert>}
      {status?.code === 'SCREENING_REVIEW' && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          The daily check found names on the Consolidated Screening List close to this person&apos;s. Compare each listed party below with the person (date of birth, nationality, address), then record &quot;Possible match cleared&quot; with the reason, or &quot;Confirmed match&quot;. Approval and the company&apos;s signature are blocked until then.
        </Alert>
      )}
      {status?.code === 'SCREENING_MATCH' && (
        <Alert severity="error" sx={{ mb: 1 }}>
          Do not approve, sign or deliver anything. Consult a lawyer. If money was received from this person, hold it, do not refund it, and report it to OFAC within 10 business days.
        </Alert>
      )}
      {!records && !error && <CircularProgress size={24} />}

      {!open && records && (
        <Button variant="outlined" size="small" onClick={startForm} sx={{ mb: 1 }}>Record a screening</Button>
      )}

      {open && (
        <Box component="form" onSubmit={submit} noValidate sx={{ p: 2, mb: 2, border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Typography variant="subtitle2" gutterBottom>Names searched</Typography>
          {form.names.map((item, index) => (
            <Stack key={index} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1 }}>
              <TextField
                label="Name"
                size="small"
                value={item.name}
                onChange={e => setName(index, { name: e.target.value })}
                inputProps={{ maxLength: 200 }}
                sx={{ flex: 2 }}
              />
              <TextField
                select
                label="Type"
                size="small"
                value={item.role}
                onChange={e => setName(index, { role: e.target.value })}
                sx={{ flex: 1, minWidth: 160 }}
              >
                {Object.entries(ROLE_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
              </TextField>
              {item.role === 'owner' && (
                <TextField
                  label="Share %"
                  size="small"
                  type="number"
                  value={item.ownershipPercent}
                  onChange={e => setName(index, { ownershipPercent: e.target.value })}
                  inputProps={{ min: 0, max: 100 }}
                  sx={{ width: 110 }}
                />
              )}
              {form.names.length > 1 && <Button size="small" onClick={() => removeName(index)}>Remove</Button>}
            </Stack>
          ))}
          <Button size="small" onClick={addName} sx={{ mb: 2 }}>Add a name</Button>

          <FormControl component="fieldset" sx={{ display: 'block', mb: 1 }}>
            <FormLabel component="legend">Result</FormLabel>
            <RadioGroup value={form.result} onChange={e => setForm(current => ({ ...current, result: e.target.value }))}>
              {MANUAL_RESULTS.filter(value => value !== 'no_match' || status?.code !== 'SCREENING_REVIEW').map(value => (
                <FormControlLabel key={value} value={value} control={<Radio size="small" />} label={RESULT_LABELS[value]} />
              ))}
            </RadioGroup>
          </FormControl>
          {form.result === 'cleared' && (
            <TextField
              label="Why the possible match is not this person"
              value={form.clearedReason}
              onChange={e => setForm(current => ({ ...current, clearedReason: e.target.value }))}
              fullWidth
              multiline
              minRows={2}
              inputProps={{ maxLength: 1000 }}
              sx={{ mb: 1 }}
            />
          )}
          <TextField
            label="Notes (optional)"
            value={form.notes}
            onChange={e => setForm(current => ({ ...current, notes: e.target.value }))}
            fullWidth
            multiline
            minRows={2}
            inputProps={{ maxLength: 2000 }}
            sx={{ mb: 1 }}
          />
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
            <Button variant="outlined" size="small" component="label">
              Attach the search result
              <input
                hidden
                type="file"
                accept={ACCEPTED}
                data-testid="screening-evidence"
                onChange={e => setForm(current => ({ ...current, file: e.target.files?.[0] || null }))}
              />
            </Button>
            <Typography variant="body2" color="text.secondary">
              {form.file ? form.file.name : 'PDF, JPEG or PNG, up to 5 MB (optional)'}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" disabled={busy}>Save screening</Button>
            <Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          </Stack>
        </Box>
      )}

      {records && records.length > 0 && (
        <Box>
          {records.map(record => (
            <Typography key={record._id} component="div" variant="body2" sx={{ mb: 0.5 }}>
              {formatDateTime(record.screenedAt)} · {RESULT_LABELS[record.result] || record.result}
              {' · '}{(record.names || []).map(item => item.name).join(', ')}
              {record.screenedBy?.name ? ` · ${record.screenedBy.name}` : ''}
              {record.method === 'automatic' ? ' · automatic' : ''}
              {record.clearedReason ? ` — ${record.clearedReason}` : ''}
              {record.evidence && (
                <>
                  {' · '}
                  <Link component="button" type="button" variant="body2" onClick={() => download(record)}>evidence</Link>
                </>
              )}
              {(record.matches || []).length > 0 && (
                <Box component="ul" sx={{ mt: 0.5, mb: 1, pl: 3 }}>
                  {record.matches.map(match => (
                    <li key={match.entryId}>
                      {match.listedName}
                      {match.type ? ` · ${match.type}` : ''}
                      {match.source ? ` · ${match.source}` : ''}
                      {(match.programs || []).length ? ` · ${match.programs.join(', ')}` : ''}
                      {match.searchedName ? ` (compared with "${match.searchedName}")` : ''}
                    </li>
                  ))}
                </Box>
              )}
            </Typography>
          ))}
        </Box>
      )}
      {records && pagination && records.length < pagination.total && (
        <Button size="small" onClick={loadOlder}>Show older records</Button>
      )}
      {records && records.length === 0 && (
        <Typography variant="body2" color="text.secondary">No screening recorded yet.</Typography>
      )}
    </Box>
  );
};

export default SanctionsScreeningCard;
