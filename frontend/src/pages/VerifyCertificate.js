import React, { useState, useEffect } from 'react';
import {
  Container,
  Typography,
  Box,
  TextField,
  Button,
  Card,
  CardContent,
  Alert,
  CircularProgress,
  Grid,
  Chip
} from '@mui/material';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/apiClient';
import { QRCodeSVG } from 'qrcode.react';
import { formatDate as formatCalendarDate } from '../utils/dateFormat';
import { localized } from '../utils/localizedContent';

// active is shown as "Valid"; the others by their own name.
const STATUS_COLORS = { active: 'success', expired: 'warning', revoked: 'error' };

// The fields of a certificate, in the order shown: [field, text key, width,
// how the value is written].
const FIELDS = [
  ['certificateId', 'vc_certificateId', 6],
  ['recipientName', 'vc_recipientName', 6],
  ['country', 'vc_country', 4],
  ['nationalIdMasked', 'vc_nationalId', 4],
  ['passportNumberMasked', 'vc_passportNumber', 4],
  ['credentialTitle', 'vc_credentialTitle', 12, 'localized'],
  ['certificateLevel', 'vc_certificateLevel', 6],
  ['grade', 'vc_grade', 6],
  ['score', 'vc_score', 6, 'score'],
  ['status', 'vc_status', 6, 'status'],
  ['assessorName', 'vc_assessor', 6],
  ['scheme', 'vc_scheme', 6],
  ['heldOn', 'vc_heldOn', 6, 'date'],
  ['duration', 'vc_duration', 6, 'hours'],
  ['heldIn', 'vc_heldIn', 6],
  ['completionDate', 'vc_completionDate', 6, 'date'],
  ['issueDate', 'vc_issueDate', 6, 'date'],
  ['expiryDate', 'vc_expiryDate', 6, 'date'],
  ['issuedBy', 'vc_issuedBy', 6]
];

const VerifyCertificate = () => {
  const { t, i18n } = useTranslation();
  const { certificateId: urlCertificateId } = useParams();
  const [searchParams] = useSearchParams();
  const qrCertificateId = searchParams.get('id');

  const [certificateId, setCertificateId] = useState(urlCertificateId || qrCertificateId || '');
  const [certificate, setCertificate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(null);

  // Auto-verify if certificate ID is provided in URL or query params
  useEffect(() => {
    if (urlCertificateId || qrCertificateId) {
      handleVerify();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlCertificateId, qrCertificateId]);

  const statusText = status => t(`vc_status_${status || 'unknown'}`, { defaultValue: status || t('vc_status_unknown') });

  const handleVerify = async (e) => {
    if (e) e.preventDefault();

    if (!certificateId.trim()) {
      setError('vc_enterId');
      return;
    }

    setLoading(true);
    setError('');
    setCertificate(null);
    setVerified(null);

    try {
      const response = await apiClient.get(`/verify/certificate/${encodeURIComponent(certificateId.trim())}`);
      setCertificate({ ...response.data.data, status: response.data.status });
      setVerified(Boolean(response.data.verified));
      if (!response.data.verified) setError(`vc_notValid_${response.data.status || 'unknown'}`);
    } catch (err) {
      setError(err.response?.status === 404 ? 'vc_notFound' : 'vc_failed');
      setVerified(false);
    } finally {
      setLoading(false);
    }
  };

  // Issue, completion and expiry dates are calendar dates.
  const formatDate = value => (value ? formatCalendarDate(value, { dateOnly: true }) : t('vc_notAvailable'));

  const valueOf = (field, kind) => {
    const value = certificate[field];
    if (kind === 'localized') return localized(value, i18n.language) || t('vc_notAvailable');
    if (kind === 'date') return formatDate(value);
    if (kind === 'score') return `${value}%`;
    if (kind === 'hours') return t('vc_hours', { value });
    if (kind === 'status') return statusText(value);
    return value;
  };
  const shown = ([field, , , kind]) => (
    field === 'certificateId' || field === 'status'
      ? true
      : kind === 'score' ? certificate[field] != null : Boolean(certificate[field])
  );

  return (
    <Container maxWidth="md">
      <Box sx={{ py: 4 }}>
        <Typography variant="h3" component="h1" gutterBottom align="center">
          {t('vc_title')}
        </Typography>
        <Typography variant="body1" color="text.secondary" align="center" sx={{ mb: 4 }}>
          {t('vc_intro')}
        </Typography>

        <Box component="form" onSubmit={handleVerify} sx={{ mb: 4 }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={9}>
              <TextField
                fullWidth
                label={t('vc_certificateId')}
                placeholder={t('vc_idPlaceholder')}
                value={certificateId}
                onChange={(e) => setCertificateId(e.target.value)}
                disabled={loading}
                inputProps={{ dir: 'ltr' }}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button fullWidth variant="contained" type="submit" disabled={loading} sx={{ height: '56px' }}>
                {loading ? <CircularProgress size={24} /> : t('vc_verify')}
              </Button>
            </Grid>
          </Grid>
        </Box>

        {error && (verified === false || error === 'vc_enterId') && (
          <Alert severity={certificate ? 'warning' : 'error'} sx={{ mb: 3 }}>
            {t(error)}
          </Alert>
        )}

        {certificate && (
          <Card elevation={3}>
            <CardContent>
              <Box sx={{ mb: 3, textAlign: 'center' }}>
                <Chip
                  label={statusText(certificate.status)}
                  color={STATUS_COLORS[certificate.status] || 'default'}
                  size="large"
                  sx={{ fontSize: '1.1rem', py: 2, px: 3 }}
                />
              </Box>

              <Grid container spacing={3}>
                {FIELDS.filter(shown).map(([field, key, width, kind]) => (
                  <Grid item xs={12} sm={width} key={field}>
                    <Typography variant="subtitle2" color="text.secondary">{t(key)}</Typography>
                    <Typography variant="body1" fontWeight="medium" dir={field === 'certificateId' ? 'ltr' : 'auto'}>
                      {valueOf(field, kind) || t('vc_notAvailable')}
                    </Typography>
                  </Grid>
                ))}

                {certificate.isRevoked && (
                  <Grid item xs={12}>
                    <Alert severity="error">
                      {t('vc_revoked')}
                      {certificate.revokedDate && ` ${t('vc_revokedOn', { date: formatDate(certificate.revokedDate) })}`}
                      {certificate.revokedReason && ` ${t('vc_revokedReason', { reason: certificate.revokedReason })}`}
                    </Alert>
                  </Grid>
                )}
              </Grid>

              {certificate.verificationUrl && verified && (
                <Box sx={{ mt: 3, textAlign: 'center' }}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    {t('vc_qrCode')}
                  </Typography>
                  <QRCodeSVG
                    value={certificate.verificationUrl}
                    size={168}
                    level="H"
                    marginSize={2}
                    title={t('vc_qrTitle')}
                  />
                </Box>
              )}
            </CardContent>
          </Card>
        )}
      </Box>
    </Container>
  );
};

export default VerifyCertificate;
