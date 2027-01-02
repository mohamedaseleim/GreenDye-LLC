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
  Chip,
  Avatar,
  List,
  ListItem,
  ListItemText,
  Divider,
} from '@mui/material';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Search, Person, Verified, School } from '@mui/icons-material';
import apiClient from '../services/apiClient';
import { formatDate } from '../utils/dateFormat';
import { localized } from '../utils/localizedContent';
import { useSiteSettings } from '../contexts/SiteSettingsContext';

// "under_review" → "Under review", "verified" → "Verified" (English; the
// page shows the vt_status_* text of the visitor's language).
export const statusLabel = status => {
  if (!status) return 'Unknown';
  const text = String(status).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// The consultant record in the shape the page shows for trainers.
export const consultantView = (data = {}, status) => ({
  kind: 'consultant',
  trainerId: data.consultantId,
  fullName: data.fullName,
  title: data.professionalTitle,
  expertise: [...(data.expertise || []), ...(data.industries || [])],
  experience: data.yearsOfExperience,
  verificationDate: data.accreditationIssueDate,
  accreditationNumber: data.accreditationNumber,
  accreditationExpiryDate: data.accreditationExpiryDate,
  verificationStatus: status
});

const VerifyTrainer = () => {
  const { t, i18n } = useTranslation();
  const { general } = useSiteSettings();
  const status = value => t(`vt_status_${value || 'unknown'}`, { defaultValue: statusLabel(value) });
  const { trainerId: urlTrainerParam, consultantId: urlConsultantId } = useParams();
  const urlTrainerId = urlTrainerParam || urlConsultantId;
  const [searchParams] = useSearchParams();
  const qrTrainerId = searchParams.get('id');
  
  const [trainerId, setTrainerId] = useState(urlTrainerId || qrTrainerId || '');
  const [trainer, setTrainer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(null);

  // Auto-verify if trainer ID is provided in URL or query params
  useEffect(() => {
    if (urlTrainerId || qrTrainerId) {
      handleVerify();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTrainerId, qrTrainerId]);

  const handleVerify = async (e) => {
    if (e) e.preventDefault();
    
    const id = trainerId.trim();
    if (!id) {
      setError(t('vt_enterId'));
      return;
    }
    // Consultant IDs start with CO-; everything else is looked up as a trainer.
    const isConsultant = /^CO-/i.test(id);

    setLoading(true);
    setError('');
    setTrainer(null);
    setVerified(null);

    try {
      const response = await apiClient.get(
        `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/verify/${isConsultant ? 'consultant' : 'trainer'}/${encodeURIComponent(id)}`
      );

      setTrainer(isConsultant
        ? consultantView(response.data.data, response.data.status)
        : { ...response.data.data, verificationStatus: response.data.status });
      setVerified(response.data.verified);
      
      if (!response.data.verified) {
        setError(t('vt_notVerified', { status: status(response.data.status) }));
      }
    } catch (err) {
      setError(t(err.response?.status === 404 ? 'vt_notFound' : 'vt_failed'));
      setVerified(false);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case 'approved':
      case 'verified':
        return 'success';
      case 'pending':
      case 'under_review':
        return 'warning';
      case 'rejected':
      case 'suspended':
      case 'revoked':
      case 'expired':
        return 'error';
      default:
        return 'default';
    }
  };

  // Titles and biographies may be written in several languages.
  const getTitle = title => localized(title, i18n.language) || t('vt_defaultTitle');
  const getBio = bio => localized(bio, i18n.language) || '';

  return (
    <Container maxWidth="md">
      <Box sx={{ py: 4 }}>
        <Typography variant="h3" gutterBottom align="center">
          {t('vt_title')}
        </Typography>
        <Typography variant="body1" color="text.secondary" align="center" sx={{ mb: 4 }}>
          {t('vt_intro')}
        </Typography>

        {/* Search Form */}
        <Box component="form" onSubmit={handleVerify} sx={{ mb: 4 }}>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={9}>
              <TextField
                fullWidth
                label={t('vt_idLabel')}
                placeholder={t('vt_idPlaceholder')}
                inputProps={{ dir: 'ltr' }}
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                disabled={loading}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                fullWidth
                variant="contained"
                type="submit"
                disabled={loading}
                sx={{ height: '56px' }}
                startIcon={loading ? <CircularProgress size={20} /> : <Search />}
              >
                {t('vt_verify')}
              </Button>
            </Grid>
          </Grid>
        </Box>

        {/* Error Message */}
        {error && verified === false && (
          <Alert severity={trainer ? 'warning' : 'error'} sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        {/* Trainer Details */}
        {trainer && (
          <Card elevation={3}>
            <CardContent>
              {/* Header with Status */}
              <Box sx={{ mb: 3, textAlign: 'center' }}>
                <Avatar
                  sx={{
                    width: 100,
                    height: 100,
                    mx: 'auto',
                    mb: 2,
                    bgcolor: 'primary.main',
                    fontSize: '3rem',
                  }}
                >
                  {['approved', 'verified'].includes(trainer.verificationStatus) ? (
                    <Verified sx={{ fontSize: 60 }} />
                  ) : (
                    <Person sx={{ fontSize: 60 }} />
                  )}
                </Avatar>
                <Chip
                  label={status(trainer.verificationStatus)}
                  color={getStatusColor(trainer.verificationStatus)}
                  size="large"
                  sx={{ fontSize: '1.1rem', py: 2, px: 3 }}
                />
              </Box>

              <Divider sx={{ my: 3 }} />

              <Grid container spacing={3}>
                {/* Trainer ID */}
                <Grid item xs={12} sm={6}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {trainer.kind === 'consultant' ? t('vt_consultantId') : t('vt_trainerId')}
                  </Typography>
                  <Typography variant="body1" fontWeight="medium">
                    {trainer.trainerId || t('vc_notAvailable')}
                  </Typography>
                </Grid>

                {trainer.accreditationNumber && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="subtitle2" color="text.secondary">
                      {t('vt_accreditationNumber')}
                    </Typography>
                    <Typography variant="body1" fontWeight="medium">
                      {trainer.accreditationNumber}
                    </Typography>
                  </Grid>
                )}

                {trainer.accreditationExpiryDate && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="subtitle2" color="text.secondary">
                      {t('vt_validUntil')}
                    </Typography>
                    <Typography variant="body1" fontWeight="medium">
                      {formatDate(trainer.accreditationExpiryDate, { dateOnly: true })}
                    </Typography>
                  </Grid>
                )}

                {/* Full Name */}
                <Grid item xs={12} sm={6}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('vt_fullName')}
                  </Typography>
                  <Typography variant="body1" fontWeight="medium">
                    {trainer.fullName || t('vc_notAvailable')}
                  </Typography>
                </Grid>

                {/* Title */}
                <Grid item xs={12}>
                  <Typography variant="subtitle2" color="text.secondary">
                    {t('vt_professionalTitle')}
                  </Typography>
                  <Typography variant="body1" fontWeight="medium">
                    {getTitle(trainer.title)}
                  </Typography>
                </Grid>

                {/* Bio */}
                {getBio(trainer.bio) && (
                  <Grid item xs={12}>
                    <Typography variant="subtitle2" color="text.secondary">
                      {t('vt_biography')}
                    </Typography>
                    <Typography variant="body1" paragraph>
                      {getBio(trainer.bio)}
                    </Typography>
                  </Grid>
                )}

                {/* Expertise */}
                {trainer.expertise && trainer.expertise.length > 0 && (
                  <Grid item xs={12}>
                    <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                      {t('vt_expertise')}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      {trainer.expertise.map((exp, index) => (
                        <Chip key={index} label={exp} color="primary" variant="outlined" />
                      ))}
                    </Box>
                  </Grid>
                )}

                {/* Experience */}
                {trainer.experience && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="subtitle2" color="text.secondary">
                      {t('vt_experience')}
                    </Typography>
                    <Typography variant="body1" fontWeight="medium">
                      {t('vt_years', { value: trainer.experience })}
                    </Typography>
                  </Grid>
                )}

                {/* Verification Date */}
                {trainer.verificationDate && (
                  <Grid item xs={12} sm={6}>
                    <Typography variant="subtitle2" color="text.secondary">
                      {t('vt_verifiedOn')}
                    </Typography>
                    <Typography variant="body1" fontWeight="medium">
                      {formatDate(trainer.verificationDate)}
                    </Typography>
                  </Grid>
                )}

                {/* Qualifications */}
                {trainer.qualifications && trainer.qualifications.length > 0 && (
                  <Grid item xs={12}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <School color="primary" />
                      <Typography variant="subtitle1" fontWeight="medium">
                        {t('vt_qualifications')}
                      </Typography>
                    </Box>
                    <List>
                      {trainer.qualifications.map((qual, index) => (
                        <ListItem key={index} sx={{ py: 1 }}>
                          <ListItemText
                            primary={qual.degree || qual.name}
                            secondary={`${qual.institution || qual.organization} ${
                              qual.year ? `(${qual.year})` : ''
                            }`}
                          />
                        </ListItem>
                      ))}
                    </List>
                  </Grid>
                )}

                {/* Certifications */}
                {trainer.certifications && trainer.certifications.length > 0 && (
                  <Grid item xs={12}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <Verified color="primary" />
                      <Typography variant="subtitle1" fontWeight="medium">
                        {t('vt_certifications')}
                      </Typography>
                    </Box>
                    <List>
                      {trainer.certifications.map((cert, index) => (
                        <ListItem key={index} sx={{ py: 1 }}>
                          <ListItemText
                            primary={cert.name}
                            secondary={`${cert.organization} ${
                              cert.year ? `(${cert.year})` : ''
                            }`}
                          />
                        </ListItem>
                      ))}
                    </List>
                  </Grid>
                )}

                {/* Languages */}
                {trainer.languages && trainer.languages.length > 0 && (
                  <Grid item xs={12}>
                    <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                      {t('vt_languages')}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      {trainer.languages.map((lang, index) => (
                        <Chip
                          key={index}
                          label={
                            typeof lang === 'object'
                              ? `${lang.language} (${lang.proficiency})`
                              : lang
                          }
                          variant="outlined"
                        />
                      ))}
                    </Box>
                  </Grid>
                )}
              </Grid>

              {/* Verification Badge */}
              {verified && trainer.verificationStatus === 'approved' && (
                <Box
                  sx={{
                    mt: 4,
                    p: 2,
                    bgcolor: 'success.light',
                    borderRadius: 1,
                    textAlign: 'center',
                  }}
                >
                  <Verified sx={{ color: 'success.dark', fontSize: 40, mb: 1 }} />
                  <Typography variant="h6" color="success.dark">
                    {t('vt_verifiedBadge')}
                  </Typography>
                  <Typography variant="body2" color="success.dark">
                    {t('vt_verifiedBadgeText', { siteName: general.siteName })}
                  </Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        )}
      </Box>
    </Container>
  );
};

export default VerifyTrainer;
