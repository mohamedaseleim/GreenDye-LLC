import React, { useEffect, useMemo, useRef, useState } from 'react';
import apiClient from '../services/apiClient';
import {
  Container, Typography, Stack, TextField, MenuItem, Button, Alert, Paper, CircularProgress, Box,
  Link as MuiLink
} from '@mui/material';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { localized } from '../utils/localizedContent';
import { servicePriceLabel } from '../utils/servicePrice';
import CountrySelect from '../components/CountrySelect';
import useRestrictedCountries from '../hooks/useRestrictedCountries';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

export default function ConsultationRequest() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const serviceSlug = useMemo(
    () => new URLSearchParams(location.search).get('service') || '',
    [location.search]
  );

  const [services, setServices] = useState([]);
  // 'loading' | 'ready' | 'error'
  const [servicesStatus, setServicesStatus] = useState('loading');
  const [f, setF] = useState({
    service: '', clientType: 'individual', title: '', challenge: '',
    country: '', deliveryMode: 'remote', preferredLanguage: language
  });
  const [msg, setMsg] = useState('');
  const [msgSeverity, setMsgSeverity] = useState('success');
  const [countryMissing, setCountryMissing] = useState(false);
  const restrictedCountries = useRestrictedCountries();
  const countryRestricted = Boolean(f.country) && restrictedCountries.includes(f.country);
  // The URL service slug last applied to the form; manual choices are kept
  // until the URL's service changes.
  const appliedSlug = useRef(null);

  useEffect(() => {
    let active = true;
    apiClient.get(`${API_URL}/api/consulting/services`)
      .then(r => { if (active) { setServices(r.data.data || []); setServicesStatus('ready'); } })
      .catch(() => { if (active) { setServices([]); setServicesStatus('error'); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (servicesStatus !== 'ready' || appliedSlug.current === serviceSlug) return;
    appliedSlug.current = serviceSlug;
    const match = serviceSlug ? services.find(s => s.slug === serviceSlug) : null;
    setF(prev => ({ ...prev, service: match ? match._id : '' }));
  }, [serviceSlug, services, servicesStatus]);

  // The service actually chosen in the form (empty for "Not sure / other").
  const formService = services.find(s => s._id === f.service) || null;
  // The service named in the URL, for the visitor-without-account view.
  const urlService = serviceSlug ? services.find(s => s.slug === serviceSlug) || null : null;
  const waitingForService = Boolean(serviceSlug) && servicesStatus === 'loading';

  const submit = async e => {
    e.preventDefault();
    if (waitingForService || countryRestricted) return;
    if (!f.country) {
      setCountryMissing(true);
      return;
    }
    try {
      const payload = { ...f, preferredLanguage: language };
      if (!payload.service) delete payload.service;
      const r = await apiClient.post(`${API_URL}/api/consulting/requests`, payload);
      setMsgSeverity('success');
      setMsg(t('requestSent', { number: r.data.data.requestNumber }));
    } catch (error) {
      setMsgSeverity('error');
      if (error.response?.data?.code === 'RESTRICTED_COUNTRY') {
        setMsg(t('countryRestricted'));
      } else {
        setMsg(error.response?.data?.message || t('loginRequired'));
      }
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="50vh">
        <CircularProgress />
      </Box>
    );
  }

  if (!isAuthenticated) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    const inquiryLink = serviceSlug ? `/alerts?service=${encodeURIComponent(serviceSlug)}` : '/alerts';
    return (
      <Container sx={{ py: 6, maxWidth: 'md' }}>
        <Typography variant="h3" component="h1" gutterBottom>{t('consultationRequest')}</Typography>
        {urlService && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t('selectedService', { name: localized(urlService.name, language) })}
            {' · '}
            {servicePriceLabel(urlService, t, language)}
          </Alert>
        )}
        <Paper variant="outlined" sx={{ p: { xs: 2.5, md: 4 } }}>
          <Typography variant="h5" gutterBottom>{t('requestAccountTitle')}</Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>{t('requestAccountText')}</Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
            <Button variant="contained" component={Link} to={`/login?next=${next}`}>{t('signInToRequest')}</Button>
            <Button variant="outlined" component={Link} to="/register">{t('createAccount')}</Button>
            <Button variant="text" component={Link} to={inquiryLink}>{t('quickInquiry')}</Button>
          </Stack>
        </Paper>
      </Container>
    );
  }

  return (
    <Container sx={{ py: 6, maxWidth: 'md' }}>
      <Typography variant="h3" component="h1" gutterBottom>{t('consultationRequest')}</Typography>
      {msg && <Alert severity={msgSeverity} sx={{ mb: 2 }}>{msg}</Alert>}
      {servicesStatus === 'error' && <Alert severity="warning" sx={{ mb: 2 }}>{t('servicesLoadError')}</Alert>}
      <Stack component="form" spacing={2} onSubmit={submit}>
        <TextField
          select
          label={t('consultationService')}
          value={f.service}
          onChange={e => setF({ ...f, service: e.target.value })}
          helperText={formService ? servicePriceLabel(formService, t, language) : ' '}
          disabled={servicesStatus !== 'ready'}
        >
          <MenuItem value="">{t('serviceNotSure')}</MenuItem>
          {services.map(s => <MenuItem key={s._id} value={s._id}>{localized(s.name, language)}</MenuItem>)}
        </TextField>
        <TextField select label={t('clientType')} value={f.clientType} onChange={e => setF({ ...f, clientType: e.target.value })}>
          {['individual', 'organization', 'company', 'factory'].map(x => <MenuItem key={x} value={x}>{t(x)}</MenuItem>)}
        </TextField>
        <TextField required label={t('requestTitle')} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <TextField required multiline minRows={5} label={t('challengeDescription')} value={f.challenge} onChange={e => setF({ ...f, challenge: e.target.value })} />
        <CountrySelect
          label={t('country')}
          language={language}
          required
          value={f.country}
          onChange={country => {
            setCountryMissing(false);
            setF({ ...f, country });
          }}
          error={countryMissing}
          helperText={countryMissing ? t('countryRequired') : ' '}
        />
        {countryRestricted && (
          <Alert severity="warning">
            {t('countryRestricted')}{' '}
            <MuiLink component={Link} to="/where-we-work">{t('compliancePolicyLink')}</MuiLink>
          </Alert>
        )}
        <Button type="submit" size="large" variant="contained" disabled={waitingForService || countryRestricted}>{t('sendRequest')}</Button>
      </Stack>
    </Container>
  );
}
