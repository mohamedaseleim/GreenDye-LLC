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

import apiClient from
  '../services/apiClient';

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
        const name = response?.data?.data?.name;
        const serviceName = typeof name === 'string'
          ? name
          : (name?.en || name?.ar || name?.fr || '');

        if (!active || !serviceName) {
          return;
        }

        const prefix = `Service: ${serviceName}\n\n`;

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

      setResult({
        severity: 'success',
        message:
          response?.data?.message
          || (
            'Your service request '
            + 'has been submitted.'
          )
      });

      setForm({
        ...initialForm
      });

      startedAtRef.current =
        Date.now();
    } catch (error) {
      setResult({
        severity: 'error',
        message:
          error?.response?.data?.message
          || (
            'Unable to submit your request. '
            + 'Please try again.'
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
        component="main"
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
              GreenDye Consulting
            </Typography>

            <Typography
              variant="h3"
              component="h1"
              gutterBottom
            >
              Service Request and Optional SMS Consent
            </Typography>

            <Typography
              color="text.secondary"
            >
              Submit a service request directly to GreenDye.
              No account or sign-in is required.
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
                label="Full Name"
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
                  label="Phone Number with Country Code"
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
                  Include the international country code,
                  beginning with +. The phone number is
                  collected to process and respond to your
                  service request. Providing a phone number
                  does not constitute consent to receive
                  SMS messages.
                </FormHelperText>
              </Box>

              <TextField
                id="service-request"
                name="request"
                label="Service Request"
                value={form.request}
                onChange={handleTextChange}
                multiline
                minRows={6}
                inputProps={{
                  minLength: 10,
                  maxLength: 5000
                }}
                helperText={
                  'Do not include passwords, payment card '
                  + 'details, or authentication credentials.'
                }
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
                  SMS Messaging Consent - Optional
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
                            'Optional SMS messaging consent'
                        }}
                      />
                    }
                    label={
                      <Typography
                        variant="body2"
                        sx={{
                          mt: 0.75,
                          lineHeight: 1.65
                        }}
                      >
                        {SMS_CONSENT_TEXT}
                      </Typography>
                    }
                  />
                </FormGroup>
              </Box>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  lineHeight: 1.7
                }}
              >
                By submitting this form, you agree to our{' '}
                <Link
                  component={RouterLink}
                  to="/terms"
                >
                  Terms and Conditions
                </Link>
                {' '}and acknowledge our{' '}
                <Link
                  component={RouterLink}
                  to="/privacy"
                >
                  Privacy Policy
                </Link>
                . SMS consent is optional and is not
                required to submit a service request or
                receive our services.
              </Typography>

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting}
              >
                {
                  submitting
                    ? 'Submitting...'
                    : 'Submit Service Request'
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
