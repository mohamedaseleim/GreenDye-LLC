import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../contexts/LanguageContext';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { localized } from '../utils/localizedContent';
import {
  createConsultationService,
  deleteConsultationService,
  listAdminConsultationServices,
  updateConsultationService
} from '../services/consultationService';

const emptyForm = {
  name: { en: '', ar: '', fr: '' },
  slug: '',
  summary: { en: '', ar: '', fr: '' },
  description: { en: '', ar: '', fr: '' },
  industriesText: '',
  clientTypes: [],
  deliveryModes: [],
  estimatedDuration: '',
  pricingModel: 'proposal',
  startingPrice: '',
  currency: 'USD',
  isPublished: false
};

const clientTypeOptions = [
  'individual',
  'organization',
  'company',
  'factory'
];

const deliveryModeOptions = [
  'remote',
  'onsite',
  'hybrid'
];

const pricingOptions = [
  'proposal',
  'fixed',
  'hourly',
  'daily'
];

const toForm = service => ({
  name: {
    en: service.name?.en || '',
    ar: service.name?.ar || '',
    fr: service.name?.fr || ''
  },
  slug: service.slug || '',
  summary: {
    en: service.summary?.en || '',
    ar: service.summary?.ar || '',
    fr: service.summary?.fr || ''
  },
  description: {
    en: service.description?.en || '',
    ar: service.description?.ar || '',
    fr: service.description?.fr || ''
  },
  industriesText: (service.industries || []).join(', '),
  clientTypes: service.clientTypes || [],
  deliveryModes: service.deliveryModes || [],
  estimatedDuration: service.estimatedDuration || '',
  pricingModel: service.pricingModel || 'proposal',
  startingPrice:
    service.startingPrice === null ||
    service.startingPrice === undefined
      ? ''
      : String(service.startingPrice),
  currency: service.currency || 'USD',
  isPublished: Boolean(service.isPublished)
});

const toggleArrayValue = (values, value) =>
  values.includes(value)
    ? values.filter(item => item !== value)
    : [...values, value];

export default function AdminConsultationServices() {
  const { t } = useTranslation();
  const { localization } = useSiteSettings();
  const { language } = useLanguage();

  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params =
        filter === 'all' ? {} : { published: filter };

      const response = await listAdminConsultationServices(params);
      setItems(response.data || []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          t('consultationServicesLoadError')
      );
    } finally {
      setLoading(false);
    }
  }, [filter, t]);

  useEffect(() => {
    load();
  }, [load]);

  const publishedCount = useMemo(
    () => items.filter(item => item.isPublished).length,
    [items]
  );

  const openCreate = () => {
    setEditingId('');
    setForm({ ...emptyForm, currency: localization.defaultCurrency || 'USD' });
    setError('');
    setNotice('');
    setDialogOpen(true);
  };

  const openEdit = service => {
    setEditingId(service._id);
    setForm(toForm(service));
    setError('');
    setNotice('');
    setDialogOpen(true);
  };

  const setLocalizedField = (field, locale, value) => {
    setForm(current => ({
      ...current,
      [field]: {
        ...current[field],
        [locale]: value
      }
    }));
  };

  const buildPayload = () => ({
    name: {
      en: form.name.en.trim(),
      ar: form.name.ar.trim(),
      fr: form.name.fr.trim()
    },
    slug: form.slug.trim(),
    summary: {
      en: form.summary.en.trim(),
      ar: form.summary.ar.trim(),
      fr: form.summary.fr.trim()
    },
    description: {
      en: form.description.en.trim(),
      ar: form.description.ar.trim(),
      fr: form.description.fr.trim()
    },
    industries: form.industriesText
      .split(',')
      .map(value => value.trim())
      .filter(Boolean),
    clientTypes: form.clientTypes,
    deliveryModes: form.deliveryModes,
    estimatedDuration: form.estimatedDuration.trim(),
    pricingModel: form.pricingModel,
    startingPrice:
      form.startingPrice === ''
        ? null
        : Number(form.startingPrice),
    currency: form.currency.trim().toUpperCase() || 'USD',
    isPublished: form.isPublished
  });

  const save = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');

    try {
      const payload = buildPayload();

      if (editingId) {
        await updateConsultationService(editingId, payload);
      } else {
        await createConsultationService(payload);
      }

      setDialogOpen(false);
      setNotice(t('consultationServiceSaved'));
      await load();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          t('consultationServiceSaveError')
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async service => {
    const name =
      localized(service.name, language) ||
      service.slug;

    if (!window.confirm(t('deleteConsultationServiceConfirm', { name }))) {
      return;
    }

    setError('');
    setNotice('');

    try {
      await deleteConsultationService(service._id);
      setNotice(t('consultationServiceDeleted'));
      await load();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          t('consultationServiceDeleteError')
      );
    }
  };

  return (
    <Container sx={{ py: 5 }}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', md: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h3">
            {t('consultationServicesManagement')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('consultationServicesManagementDescription')}
          </Typography>
        </Box>

        <Stack direction="row" spacing={1}>
          <Tooltip title={t('refresh')}>
            <IconButton onClick={load} disabled={loading}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={openCreate}
          >
            {t('addConsultationService')}
          </Button>
        </Stack>
      </Stack>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ my: 3 }}
      >
        <TextField
          select
          size="small"
          label={t('publicationStatus')}
          value={filter}
          onChange={event => setFilter(event.target.value)}
          sx={{ minWidth: 220 }}
        >
          <MenuItem value="all">{t('all')}</MenuItem>
          <MenuItem value="true">{t('published')}</MenuItem>
          <MenuItem value="false">{t('unpublished')}</MenuItem>
        </TextField>

        <Chip
          label={`${t('total')}: ${items.length}`}
          variant="outlined"
        />
        <Chip
          color="success"
          label={`${t('published')}: ${publishedCount}`}
          variant="outlined"
        />
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {notice && (
        <Alert
          severity="success"
          sx={{ mb: 2 }}
          onClose={() => setNotice('')}
        >
          {notice}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3}>
          {items.map(service => (
            <Grid item xs={12} md={6} lg={4} key={service._id}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="flex-start"
                    spacing={2}
                  >
                    <Box>
                      <Typography variant="h5">
                        {localized(service.name, language) ||
                          service.slug}
                      </Typography>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        /{service.slug}
                      </Typography>
                    </Box>

                    <Chip
                      size="small"
                      color={
                        service.isPublished
                          ? 'success'
                          : 'default'
                      }
                      label={
                        service.isPublished
                          ? t('published')
                          : t('unpublished')
                      }
                    />
                  </Stack>

                  <Typography sx={{ my: 2 }}>
                    {localized(
                      service.summary || service.description,
                      language
                    ) || t('noDescription')}
                  </Typography>

                  <Stack
                    direction="row"
                    spacing={1}
                    useFlexGap
                    flexWrap="wrap"
                  >
                    <Chip
                      size="small"
                      label={t(service.pricingModel || 'proposal')}
                    />
                    {service.startingPrice !== null &&
                      service.startingPrice !== undefined && (
                        <Chip
                          size="small"
                          label={`${service.startingPrice} ${
                            service.currency || 'USD'
                          }`}
                        />
                      )}
                    {service.estimatedDuration && (
                      <Chip
                        size="small"
                        label={service.estimatedDuration}
                      />
                    )}
                  </Stack>

                  <Divider sx={{ my: 2 }} />

                  <Stack direction="row" justifyContent="flex-end">
                    <Tooltip title={t('edit')}>
                      <IconButton onClick={() => openEdit(service)}>
                        <EditOutlinedIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t('delete')}>
                      <IconButton
                        color="error"
                        onClick={() => remove(service)}
                      >
                        <DeleteOutlineIcon />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}

          {!items.length && (
            <Grid item xs={12}>
              <Alert severity="info">
                {t('noConsultationServicesAdmin')}
              </Alert>
            </Grid>
          )}
        </Grid>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <Box component="form" onSubmit={save}>
          <DialogTitle>
            {editingId
              ? t('editConsultationService')
              : t('addConsultationService')}
          </DialogTitle>

          <DialogContent dividers>
            <Stack spacing={3}>
              <Typography variant="h6">
                {t('serviceIdentity')}
              </Typography>

              <Grid container spacing={2}>
                {['en', 'ar', 'fr'].map(locale => (
                  <Grid item xs={12} md={4} key={`name-${locale}`}>
                    <TextField
                      required={locale === 'en'}
                      fullWidth
                      label={`${t('serviceName')} (${locale.toUpperCase()})`}
                      value={form.name[locale]}
                      onChange={event =>
                        setLocalizedField(
                          'name',
                          locale,
                          event.target.value
                        )
                      }
                    />
                  </Grid>
                ))}

                <Grid item xs={12} md={6}>
                  <TextField
                    required
                    fullWidth
                    label={t('slug')}
                    value={form.slug}
                    helperText={t('slugHelp')}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        slug: event.target.value
                      }))
                    }
                  />
                </Grid>

                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label={t('estimatedDuration')}
                    value={form.estimatedDuration}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        estimatedDuration: event.target.value
                      }))
                    }
                  />
                </Grid>
              </Grid>

              <Divider />

              <Typography variant="h6">
                {t('serviceContent')}
              </Typography>

              {['en', 'ar', 'fr'].map(locale => (
                <Grid container spacing={2} key={`content-${locale}`}>
                  <Grid item xs={12} md={5}>
                    <TextField
                      fullWidth
                      multiline
                      minRows={3}
                      label={`${t('summary')} (${locale.toUpperCase()})`}
                      value={form.summary[locale]}
                      onChange={event =>
                        setLocalizedField(
                          'summary',
                          locale,
                          event.target.value
                        )
                      }
                    />
                  </Grid>

                  <Grid item xs={12} md={7}>
                    <TextField
                      fullWidth
                      multiline
                      minRows={3}
                      label={`${t('description')} (${locale.toUpperCase()})`}
                      value={form.description[locale]}
                      onChange={event =>
                        setLocalizedField(
                          'description',
                          locale,
                          event.target.value
                        )
                      }
                    />
                  </Grid>
                </Grid>
              ))}

              <Divider />

              <Typography variant="h6">
                {t('serviceAvailability')}
              </Typography>

              <TextField
                fullWidth
                label={t('industries')}
                helperText={t('industriesHelp')}
                value={form.industriesText}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    industriesText: event.target.value
                  }))
                }
              />

              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  {t('clientTypes')}
                </Typography>
                <Stack direction="row" useFlexGap flexWrap="wrap">
                  {clientTypeOptions.map(value => (
                    <FormControlLabel
                      key={value}
                      control={
                        <Switch
                          checked={form.clientTypes.includes(value)}
                          onChange={() =>
                            setForm(current => ({
                              ...current,
                              clientTypes: toggleArrayValue(
                                current.clientTypes,
                                value
                              )
                            }))
                          }
                        />
                      }
                      label={t(value)}
                    />
                  ))}
                </Stack>
              </Box>

              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  {t('deliveryModes')}
                </Typography>
                <Stack direction="row" useFlexGap flexWrap="wrap">
                  {deliveryModeOptions.map(value => (
                    <FormControlLabel
                      key={value}
                      control={
                        <Switch
                          checked={form.deliveryModes.includes(value)}
                          onChange={() =>
                            setForm(current => ({
                              ...current,
                              deliveryModes: toggleArrayValue(
                                current.deliveryModes,
                                value
                              )
                            }))
                          }
                        />
                      }
                      label={t(value)}
                    />
                  ))}
                </Stack>
              </Box>

              <Divider />

              <Typography variant="h6">
                {t('pricingAndPublication')}
              </Typography>

              <Grid container spacing={2}>
                <Grid item xs={12} md={4}>
                  <TextField
                    select
                    fullWidth
                    label={t('pricingModel')}
                    value={form.pricingModel}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        pricingModel: event.target.value
                      }))
                    }
                  >
                    {pricingOptions.map(value => (
                      <MenuItem key={value} value={value}>
                        {t(value)}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>

                <Grid item xs={12} md={4}>
                  <TextField
                    fullWidth
                    type="number"
                    inputProps={{ min: 0, step: 'any' }}
                    label={t('startingPrice')}
                    value={form.startingPrice}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        startingPrice: event.target.value
                      }))
                    }
                  />
                </Grid>

                <Grid item xs={12} md={4}>
                  <TextField
                    select
                    fullWidth
                    label={t('currency')}
                    value={form.currency}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        currency: event.target.value
                      }))
                    }
                  >
                    {[...new Set([...(localization.availableCurrencies || []), form.currency].filter(Boolean))].map(code => (
                      <MenuItem key={code} value={code}>{code}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </Grid>

              <FormControlLabel
                control={
                  <Switch
                    checked={form.isPublished}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        isPublished: event.target.checked
                      }))
                    }
                  />
                }
                label={t('publishService')}
              />
            </Stack>
          </DialogContent>

          <DialogActions>
            <Button
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={saving}
            >
              {saving ? t('saving') : t('save')}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Container>
  );
}
