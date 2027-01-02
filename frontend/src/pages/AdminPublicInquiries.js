import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import apiClient from '../services/apiClient';
import { formatDateTime } from '../utils/dateFormat';

const STATUSES = [
  'new',
  'in_progress',
  'resolved',
  'spam'
];

const formatDate = value => (
  value
    ? formatDateTime(value)
    : 'Not available'
);

export default function AdminPublicInquiries() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await apiClient.get(
        '/public-inquiries/admin',
        {
          params: {
            page: 1,
            limit: 100
          }
        }
      );

      setItems(response?.data?.data || []);
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message
        || 'Unable to load public inquiries.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateItem = (id, property, value) => {
    setItems(previous => previous.map(item => {
      if (item._id !== id) {
        return item;
      }

      const updated = {
        ...item
      };

      Reflect.set(
        updated,
        property,
        value
      );

      return updated;
    }));
  };

  const save = async item => {
    setSavingId(item._id);
    setError('');

    try {
      await apiClient.put(
        `/public-inquiries/admin/${item._id}/status`,
        {
          status: item.status,
          adminNotes: item.adminNotes || ''
        }
      );

      await load();
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message
        || 'Unable to update the inquiry.'
      );
    } finally {
      setSavingId('');
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack spacing={3}>
        <Box>
          <Typography variant="h3" component="h1">
            Public Inquiries
          </Typography>

          <Typography color="text.secondary">
            Customer data and SMS consent evidence are read-only.
            Administrators may update only the workflow status and
            internal notes.
          </Typography>
        </Box>

        {error && (
          <Alert severity="error">
            {error}
          </Alert>
        )}

        {loading ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress />
          </Box>
        ) : items.length === 0 ? (
          <Alert severity="info">
            No public inquiries are currently available.
          </Alert>
        ) : (
          <Stack spacing={2}>
            {items.map(item => (
              <Paper key={item._id} sx={{ p: 3 }}>
                <Stack spacing={2}>
                  <Stack
                    direction={{ xs: 'column', md: 'row' }}
                    justifyContent="space-between"
                    spacing={2}
                  >
                    <Box>
                      <Typography variant="h6">
                        {item.fullName}
                      </Typography>

                      <Typography variant="body2">
                        {item.phone}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        Submitted: {formatDate(item.createdAt)}
                      </Typography>
                    </Box>

                    <Stack direction="row" spacing={1}>
                      <Chip label={item.status} />

                      <Chip
                        label={
                          item.smsConsent
                            ? 'SMS consent: Yes'
                            : 'SMS consent: No'
                        }
                        color={
                          item.smsConsent
                            ? 'success'
                            : 'default'
                        }
                        variant="outlined"
                      />
                    </Stack>
                  </Stack>

                  <Box>
                    <Typography variant="subtitle2">
                      Service request
                    </Typography>

                    <Typography sx={{ whiteSpace: 'pre-wrap' }}>
                      {item.request}
                    </Typography>
                  </Box>

                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <Typography variant="subtitle2">
                      SMS consent evidence
                    </Typography>

                    <Typography variant="body2">
                      Consent: {item.smsConsent ? 'Yes' : 'No'}
                    </Typography>

                    <Typography variant="body2">
                      Consent date: {formatDate(item.smsConsentAt)}
                    </Typography>

                    <Typography variant="body2">
                      Version: {item.smsConsentVersion || 'Not available'}
                    </Typography>

                    <Typography variant="body2">
                      Source: {
                        item.smsConsentSource
                        || item.sourcePage
                        || 'Not available'
                      }
                    </Typography>
                  </Paper>

                  <TextField
                    select
                    label="Status"
                    value={item.status}
                    onChange={event => updateItem(
                      item._id,
                      'status',
                      event.target.value
                    )}
                  >
                    {STATUSES.map(value => (
                      <MenuItem key={value} value={value}>
                        {value}
                      </MenuItem>
                    ))}
                  </TextField>

                  <TextField
                    label="Internal admin notes"
                    value={item.adminNotes || ''}
                    onChange={event => updateItem(
                      item._id,
                      'adminNotes',
                      event.target.value
                    )}
                    inputProps={{
                      maxLength: 3000
                    }}
                    multiline
                    minRows={3}
                    fullWidth
                  />

                  <Button
                    variant="contained"
                    disabled={savingId === item._id}
                    onClick={() => save(item)}
                  >
                    {
                      savingId === item._id
                        ? 'Saving...'
                        : 'Save status and notes'
                    }
                  </Button>

                  {item.resolvedAt && (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                    >
                      Resolved: {formatDate(item.resolvedAt)}
                    </Typography>
                  )}
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
      </Stack>
    </Container>
  );
}
