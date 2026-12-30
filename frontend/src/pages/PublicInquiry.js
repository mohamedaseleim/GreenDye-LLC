import React, {
  useEffect,
  useRef,
  useState
} from 'react';

import {
  Alert,
  Box,
  Button,
  Checkbox,
  Container,
  FormControlLabel,
  FormGroup,
  FormHelperText,
  Link,
  Paper,
  Stack,
  TextField,
  Typography
} from '@mui/material';

import {
  Link as RouterLink
} from 'react-router-dom';

import {
  useTranslation
} from 'react-i18next';

import apiClient from
  '../services/apiClient';

import {
  localized
} from '../utils/localizedContent';

// The server answers in English; show the visitor a message in their
// own language, picked from the status code and the field named.
export const inquiryErrorKey = error => {
  const status =
    error?.response?.status;

  const serverMessage = String(
    error?.response?.data?.message || ''
  );

  if (status === 429) {
    return 'inq_errRate';
  }

  if (
    status === 403
    && error?.response?.data?.code
      === 'RESTRICTED_COUNTRY'
  ) {
    return 'inq_errCountry';
  }

  if (status === 400) {
    if (/^phone\b/.test(serverMessage)) {
      return 'inq_errPhone';
    }

    if (/^fullName\b/.test(serverMessage)) {
      return 'inq_errName';
    }

    if (/^request\b/.test(serverMessage)) {
      return 'inq_errRequest';
    }
  }

  return 'inq_error';
};

const SMS_CONSENT_TEXT = [
  'I agree to receive recurring SMS text messages ',
  'from GreenDye for Training & Consultancy LLC ',
  'regarding my service requests and service updates. ',
  'Message frequency varies. Message and data rates ',
  'may apply. Consent is not a condition of purchase ',
  'or receiving services. Reply STOP to opt out and ',
  'HELP for help. My mobile number and SMS consent ',
  'information will not be shared with third parties ',
  'or affiliates for their own marketing or ',
  'promotional purposes.'
].join('');

const initialForm = Object.freeze({
  fullName: '',
  phone: '+1',
  request: '',
  smsConsent: false,
  companyWebsite: ''
});

const PublicInquiry = () => {
  const {
    t,
    i18n
  } = useTranslation();

  const startedAtRef = useRef(Date.now());

  const [
    form,
    setForm
  ] = useState({
    ...initialForm
  });

  const [
    submitting,
    setSubmitting
  ] = useState(false);

  const [
    result,
    setResult
  ] = useState(null);

  // When opened from a service card (/alerts?service=<slug>), start the
  // request text with that service's name so the team knows what was chosen.
  useEffect(() => {
    const slug = new URLSearchParams(
      window.location.search
    ).get('service');

    if (!slug || !/^[a-z0-9-]{1,120}$/.test(slug)) {
      return undefined;
    }

    let active = true;

    apiClient
      .get(`/consulting/services/${slug}`)
      .then(response => {
        const serviceName = localized(
          response?.data?.data?.name,
          i18n.language
        );

        if (!active || !serviceName) {
          return;
        }

        const prefix = `${t('inq_servicePrefix', { name: serviceName })}\n\n`;

        // Keep anything the visitor typed before the lookup finished.
        setForm(previous => (
          previous.request.startsWith(prefix)
            ? previous
            : {
              ...previous,
              request: `${prefix}${previous.request}`
            }
        ));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
    // Run once on page load; the language at that moment picks the prefix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTextChange = event => {
    const {
      name,
      value
    } = event.target;

    setForm(previous => ({
      ...previous,
      [name]: value
    }));
  };

  const handleConsentChange = event => {
    setForm(previous => ({
      ...previous,
      smsConsent:
        event.target.checked
    }));
  };

  const handleSubmit = async event => {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setResult(null);

    try {
      const response =
        await apiClient.post(
          '/public-inquiries',
          {
            fullName:
              form.fullName.trim(),
            phone:
              form.phone.trim(),
            request:
              form.request.trim(),
            smsConsent:
              form.smsConsent,
            companyWebsite:
              form.companyWebsite,
            formStartedAt:
              startedAtRef.current
          }
        );

      if (!response?.data?.success) {
        throw new Error('Unexpected response');
      }

      setResult({
        severity: 'success',
        message: t('inq_success')
      });

      setForm({
        ...initialForm
      });

      startedAtRef.current =
        Date.now();
    } catch (error) {
      setResult({
        severity: 'error',
        message: t(
          inquiryErrorKey(error)
        )
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container
      maxWidth="md"
      sx={{
        py: {
          xs: 4,
          md: 7
        }
      }}
    >
      <Paper
        // The page layout already provides <main>; avoid nesting a second one.
        component="section"
        variant="outlined"
        sx={{
          p: {
            xs: 2.5,
            sm: 4,
            md: 5
          },
          borderRadius: 2
        }}
      >
        <Stack spacing={3}>
          <Box>
            <Typography
              variant="overline"
              color="primary.main"
              fontWeight={700}
            >
              {t('inq_brand')}
            </Typography>

            <Typography
              variant="h3"
              component="h1"
              gutterBottom
            >
              {t('inq_title')}
            </Typography>

            <Typography
              color="text.secondary"
            >
              {t('inq_intro')}
            </Typography>
          </Box>

          {result && (
            <Alert
              severity={result.severity}
              role="status"
            >
              {result.message}
            </Alert>
          )}

          <Box
            component="form"
            onSubmit={handleSubmit}
            noValidate={false}
            autoComplete="off"
          >
            <Stack spacing={3}>
              <TextField
                id="full-name"
                name="fullName"
                label={t('inq_fullName')}
                value={form.fullName}
                onChange={handleTextChange}
                autoComplete="name"
                inputProps={{
                  minLength: 2,
                  maxLength: 120
                }}
                required
                fullWidth
              />

              <Box>
                <TextField
                  id="phone"
                  name="phone"
                  type="tel"
                  label={t('inq_phone')}
                  placeholder="+1 202 555 0123"
                  value={form.phone}
                  onChange={handleTextChange}
                  autoComplete="tel"
                  inputProps={{
                    inputMode: 'tel',
                    minLength: 8,
                    maxLength: 40
                  }}
                  required
                  fullWidth
                />

                <FormHelperText>
                  {t('inq_phoneHelp')}
                </FormHelperText>
              </Box>

              <TextField
                id="service-request"
                name="request"
                label={t('inq_request')}
                value={form.request}
                onChange={handleTextChange}
                multiline
                minRows={6}
                inputProps={{
                  minLength: 10,
                  maxLength: 5000
                }}
                helperText={t('inq_requestHelp')}
                required
                fullWidth
              />

              <Box
                aria-hidden="true"
                sx={{
                  position: 'absolute',
                  left: '-10000px',
                  width: 1,
                  height: 1,
                  overflow: 'hidden'
                }}
              >
                <TextField
                  id="public-inquiry-check"
                  name="companyWebsite"
                  value={form.companyWebsite}
                  onChange={handleTextChange}
                  autoComplete="one-time-code"
                  inputProps={{
                    tabIndex: -1,
                    'aria-hidden': 'true',
                    autoComplete: 'one-time-code'
                  }}
                />
              </Box>

              <Box
                component="fieldset"
                sx={{
                  m: 0,
                  p: 2.5,
                  border: '1px solid',
                  borderColor: 'divider',
                  borderRadius: 1
                }}
              >
                <Typography
                  component="legend"
                  fontWeight={700}
                  sx={{
                    px: 1
                  }}
                >
                  {t('inq_smsLegend')}
                </Typography>

                <FormGroup>
                  <FormControlLabel
                    sx={{
                      alignItems: 'flex-start'
                    }}
                    control={
                      <Checkbox
                        id="sms-consent"
                        name="smsConsent"
                        checked={
                          form.smsConsent
                        }
                        onChange={
                          handleConsentChange
                        }
                        inputProps={{
                          'aria-label':
                            t('inq_smsAria')
                        }}
                      />
                    }
                    label={
                      // English text: keep it left to right on the
                      // Arabic page so punctuation stays at line ends.
                      <Typography
                        variant="body2"
                        dir="ltr"
                        lang="en"
                        sx={{
                          mt: 0.75,
                          lineHeight: 1.65,
                          textAlign: 'start'
                        }}
                      >
                        {SMS_CONSENT_TEXT}
                      </Typography>
                    }
                  />
                </FormGroup>

                {/* The consent text stays in English: it is the version
                    the server records (by hash) with each request. */}
                {t('inq_smsEnglishNote') && (
                  <FormHelperText>
                    {t('inq_smsEnglishNote')}
                  </FormHelperText>
                )}
              </Box>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  lineHeight: 1.7
                }}
              >
                {t('inq_agreeStart')}{' '}
                <Link
                  component={RouterLink}
                  to="/terms"
                >
                  {t('inq_terms')}
                </Link>
                {' '}{t('inq_agreeMiddle')}{' '}
                <Link
                  component={RouterLink}
                  to="/privacy"
                >
                  {t('inq_privacy')}
                </Link>
                {t('inq_agreeEnd')}
              </Typography>

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting}
              >
                {
                  submitting
                    ? t('inq_submitting')
                    : t('inq_submit')
                }
              </Button>
            </Stack>
          </Box>
        </Stack>
      </Paper>
    </Container>
  );
};

export {
  SMS_CONSENT_TEXT,
  initialForm
};

export default PublicInquiry;
