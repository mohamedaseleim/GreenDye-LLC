import React, {
  useCallback,
  useEffect,
  useState
} from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/apiClient';

const statusValues = [
  'new',
  'in_progress',
  'resolved',
  'spam'
];

const statusColors = {
  new: 'info',
  in_progress: 'warning',
  resolved: 'success',
  spam: 'error'
};

const getErrorMessage = (error, fallback) =>
  error?.response?.data?.message
  || error?.message
  || fallback;

export default function AdminContactMessages() {
  const { t } = useTranslation();

  const [messages, setMessages] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await apiClient.get('/contact', {
        params: {
          page: 1,
          limit: 100
        }
      });

      const items = response?.data?.data || [];

      setMessages(items);
      setDrafts(
        Object.fromEntries(
          items.map(item => [
            item._id,
            {
              status: item.status || 'new',
              adminNotes: item.adminNotes || ''
            }
          ])
        )
      );
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          t('contactMessagesLoadError')
        )
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const updateDraft = (id, field, value) => {
    setDrafts(current => ({
      ...current,
      [id]: {
        ...(current[id] || {}),
        [field]: value
      }
    }));
  };

  const saveMessage = async id => {
    const draft = drafts[id];

    if (!draft) {
      return;
    }

    setBusyId(id);
    setError('');
    setSuccess('');

    try {
      const response = await apiClient.put(
        `/contact/${id}`,
        {
          status: draft.status,
          adminNotes: draft.adminNotes
        }
      );

      const updated = response?.data?.data;

      setMessages(current =>
        current.map(item =>
          item._id === id
            ? updated
            : item
        )
      );

      setDrafts(current => ({
        ...current,
        [id]: {
          status: updated?.status || draft.status,
          adminNotes:
            updated?.adminNotes
            ?? draft.adminNotes
        }
      }));

      setSuccess(t('contactMessageSaved'));
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          t('contactMessageSaveError')
        )
      );
    } finally {
      setBusyId('');
    }
  };

  const deleteMessage = async item => {
    const confirmed = window.confirm(
      t('deleteContactMessageConfirm', {
        subject: item.subject || t('noSubject')
      })
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(item._id);
    setError('');
    setSuccess('');

    try {
      await apiClient.delete(`/contact/${item._id}`);

      setMessages(current =>
        current.filter(message => message._id !== item._id)
      );

      setDrafts(current => {
        const next = { ...current };
        delete next[item._id];
        return next;
      });

      setSuccess(t('contactMessageDeleted'));
    } catch (requestError) {
      setError(
        getErrorMessage(
          requestError,
          t('contactMessageDeleteError')
        )
      );
    } finally {
      setDeletingId('');
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack
        direction={{
          xs: 'column',
          sm: 'row'
        }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{
          xs: 'stretch',
          sm: 'center'
        }}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h3" component="h1" gutterBottom>
            {t('contactMessages')}
          </Typography>

          <Typography color="text.secondary">
            {t('contactMessagesDescription')}
          </Typography>
        </Box>

        <Button
          variant="outlined"
          onClick={load}
          disabled={loading}
        >
          {t('refresh')}
        </Button>
      </Stack>

      {error && (
        <Alert
          severity="error"
          onClose={() => setError('')}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}

      {success && (
        <Alert
          severity="success"
          onClose={() => setSuccess('')}
          sx={{ mb: 2 }}
        >
          {success}
        </Alert>
      )}

      {loading ? (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            py: 8
          }}
        >
          <CircularProgress />
        </Box>
      ) : messages.length === 0 ? (
        <Alert severity="info">
          {t('noContactMessages')}
        </Alert>
      ) : (
        <Stack spacing={2}>
          {messages.map(item => {
            const draft = drafts[item._id] || {
              status: item.status || 'new',
              adminNotes: item.adminNotes || ''
            };

            const saving = busyId === item._id;
            const deleting = deletingId === item._id;
            const changed =
              draft.status !== (item.status || 'new')
              || draft.adminNotes !== (item.adminNotes || '');

            return (
              <Paper
                key={item._id}
                variant="outlined"
                sx={{ p: 3 }}
              >
                <Stack spacing={3}>
                  <Stack
                    direction={{
                      xs: 'column',
                      md: 'row'
                    }}
                    justifyContent="space-between"
                    spacing={2}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        variant="h6"
                        sx={{ overflowWrap: 'anywhere' }}
                      >
                        {item.subject || t('noSubject')}
                      </Typography>

                      <Typography
                        color="text.secondary"
                        sx={{ overflowWrap: 'anywhere' }}
                      >
                        {item.name} · {item.email}
                      </Typography>

                      <Typography
                        sx={{
                          mt: 2,
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere'
                        }}
                      >
                        {item.message}
                      </Typography>
                    </Box>

                    <Chip
                      label={t(`contactStatus_${item.status || 'new'}`)}
                      color={statusColors[item.status] || 'default'}
                      sx={{ alignSelf: 'flex-start' }}
                    />
                  </Stack>

                  <Stack
                    direction={{
                      xs: 'column',
                      md: 'row'
                    }}
                    spacing={2}
                    alignItems="flex-start"
                  >
                    <FormControl
                      fullWidth
                      sx={{ maxWidth: { md: 260 } }}
                    >
                      <InputLabel id={`status-${item._id}`}>
                        {t('status')}
                      </InputLabel>

                      <Select
                        labelId={`status-${item._id}`}
                        label={t('status')}
                        value={draft.status}
                        disabled={saving || deleting}
                        onChange={event =>
                          updateDraft(
                            item._id,
                            'status',
                            event.target.value
                          )
                        }
                      >
                        {statusValues.map(status => (
                          <MenuItem
                            key={status}
                            value={status}
                          >
                            {t(`contactStatus_${status}`)}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>

                    <TextField
                      fullWidth
                      multiline
                      minRows={3}
                      label={t('administrativeNotes')}
                      value={draft.adminNotes}
                      disabled={saving || deleting}
                      inputProps={{ maxLength: 3000 }}
                      helperText={t(
                        'administrativeNotesCharacterCount',
                        {
                          count: draft.adminNotes.length
                        }
                      )}
                      onChange={event =>
                        updateDraft(
                          item._id,
                          'adminNotes',
                          event.target.value
                        )
                      }
                    />
                  </Stack>

                  <Stack
                    direction={{
                      xs: 'column',
                      sm: 'row'
                    }}
                    spacing={1}
                    justifyContent="flex-end"
                  >
                    <Button
                      variant="contained"
                      disabled={!changed || saving || deleting}
                      onClick={() => saveMessage(item._id)}
                    >
                      {saving
                        ? t('saving')
                        : t('saveStatusAndNotes')}
                    </Button>

                    <Button
                      color="error"
                      variant="outlined"
                      disabled={saving || deleting}
                      onClick={() => deleteMessage(item)}
                    >
                      {deleting
                        ? t('deleting')
                        : t('delete')}
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Container>
  );
}
