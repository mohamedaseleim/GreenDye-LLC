// The daily automatic check against the Consolidated Screening List, shown
// in the Compliance tab: the latest runs, and a button to run it now.

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import adminService from '../services/adminService';

const formatDateTime = value => (value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '');
const errorText = err => err?.response?.data?.message || err?.message || 'Something went wrong';
export const STATUS_LABELS = { ok: 'Done', partial: 'Done, some people could not be checked', failed: 'Failed', running: 'Running' };

const ScreeningRuns = () => {
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getScreeningRuns(10);
      setRuns(res.data || []);
    } catch (err) {
      setError(errorText(err));
      setRuns(current => current || []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const start = async () => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await adminService.startScreeningRun();
      setInfo(res.message || 'The check has started.');
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="h6" gutterBottom>Daily check against the Consolidated Screening List</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Every day at 05:00 Cairo time the server downloads the U.S. Consolidated Screening List and compares it with the names of approved trainers, verified consultants and the clients of ongoing projects. New possible matches appear on the person&apos;s sanctions screening card and on the admin dashboard, and are emailed to the contact address in General settings.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {info && <Alert severity="info" sx={{ mb: 1 }}>{info}</Alert>}
      {runs && runs.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>No check has run yet.</Typography>
      )}
      {runs && runs.length > 0 && (
        <Table size="small" sx={{ mb: 1 }}>
          <TableHead>
            <TableRow>
              <TableCell>Started</TableCell>
              <TableCell>How</TableCell>
              <TableCell>Result</TableCell>
              <TableCell align="right">List entries</TableCell>
              <TableCell align="right">People checked</TableCell>
              <TableCell align="right">Possible matches</TableCell>
              <TableCell align="right">New to review</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {runs.map(run => (
              <TableRow key={run._id}>
                <TableCell>{formatDateTime(run.startedAt)}</TableCell>
                <TableCell>{run.trigger === 'manual' ? `Manual${run.startedBy?.name ? ` (${run.startedBy.name})` : ''}` : 'Daily'}</TableCell>
                <TableCell>{STATUS_LABELS[run.status] || run.status}{run.error ? ` — ${run.error}` : ''}</TableCell>
                <TableCell align="right">{run.listEntries ?? ''}</TableCell>
                <TableCell align="right">{run.peopleChecked ?? ''}</TableCell>
                <TableCell align="right">{run.possibleMatches ?? ''}</TableCell>
                <TableCell align="right">{run.newRecords ?? ''}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Stack direction="row" spacing={1}>
        <Button size="small" variant="outlined" onClick={start} disabled={busy}>Run the check now</Button>
        <Button size="small" onClick={load} disabled={busy}>Refresh</Button>
      </Stack>
    </Box>
  );
};

export default ScreeningRuns;
