// The records behind the compliance policy, shown in the Compliance tab:
// reviews of the list of excluded countries, and the count of requests
// refused because of their country (no personal data is kept).

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from '@mui/material';
import adminService from '../services/adminService';
import { countryName } from '../utils/countries';

export const FORM_LABELS = {
  consultation_request: 'Consultation request',
  public_inquiry: 'Quick inquiry',
  network_application: 'Join our network'
};

const formatDateTime = value => (value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '');
const errorText = err => err?.response?.data?.message || err?.message || 'Something went wrong';

// "+CU −IL" for what a save changed, or "no change".
export const changeText = review => {
  const parts = [
    ...(review.added || []).map(code => `+${code}`),
    ...(review.removed || []).map(code => `−${code}`)
  ];
  return parts.length ? parts.join(' ') : 'no change';
};

const ComplianceRecords = ({ refreshKey }) => {
  const [reviews, setReviews] = useState(null);
  const [reviewPages, setReviewPages] = useState(null);
  const [refusals, setRefusals] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [reviewRes, refusalRes] = await Promise.all([
        adminService.getComplianceReviews(),
        adminService.getComplianceRefusals(12)
      ]);
      setReviews(reviewRes.data || []);
      setReviewPages(reviewRes.pagination || null);
      setRefusals(refusalRes);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  // Older reviews, a page at a time: they are kept for ten years.
  const loadOlderReviews = async () => {
    setError('');
    try {
      const res = await adminService.getComplianceReviews((reviewPages?.page || 1) + 1);
      setReviews(current => [...(current || []), ...(res.data || [])]);
      setReviewPages(res.pagination || null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  useEffect(() => { load(); }, [load, refreshKey]);

  const downloadCsv = async () => {
    try {
      const blob = await adminService.downloadComplianceRefusalsCsv();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `compliance-refusals-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Box sx={{ mt: 4 }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Typography variant="h6" gutterBottom>Reviews of the list</Typography>
      {reviews && reviews.length === 0 && (
        <Typography variant="body2" color="text.secondary">No review recorded yet.</Typography>
      )}
      {reviews && reviews.map(review => (
        <Typography key={review._id} variant="body2" sx={{ mb: 0.5 }}>
          {formatDateTime(review.reviewedAt)}
          {review.reviewedBy?.name ? ` · ${review.reviewedBy.name}` : ''}
          {` · ${(review.countries || []).length} countries · ${changeText(review)}`}
          {review.note ? ` — ${review.note}` : ''}
        </Typography>
      ))}
      {reviews && reviewPages && reviews.length < reviewPages.total && (
        <Button size="small" onClick={loadOlderReviews}>Show older reviews</Button>
      )}

      <Typography variant="h6" gutterBottom sx={{ mt: 3 }}>Requests refused because of their country</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Last 12 months. Only the date, the form and the country are kept, for ten years.
      </Typography>
      {refusals && refusals.data.length === 0 && (
        <Typography variant="body2" color="text.secondary">No request was refused in this period.</Typography>
      )}
      {refusals && refusals.data.length > 0 && (
        <Table size="small" sx={{ mb: 1 }}>
          <TableHead>
            <TableRow>
              <TableCell>Month</TableCell>
              <TableCell>Country</TableCell>
              <TableCell>Form</TableCell>
              <TableCell align="right">Requests</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {refusals.data.map(row => (
              <TableRow key={`${row.month}-${row.country}-${row.form}`}>
                <TableCell>{row.month}</TableCell>
                <TableCell>{row.country ? `${countryName(row.country, 'en')} (${row.country})` : '—'}</TableCell>
                <TableCell>{FORM_LABELS[row.form] || row.form}</TableCell>
                <TableCell align="right">{row.count}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {refusals && (
        <Button size="small" variant="outlined" onClick={downloadCsv}>Download all months (CSV)</Button>
      )}
    </Box>
  );
};

export default ComplianceRecords;
