import React, { useState } from 'react';
import { useNavigate, useLocation, Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Link,
  Paper,
  TextField,
  Typography
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../services/apiClient';
import { toast } from 'react-toastify';
import { safeNextPath } from '../utils/safeRedirect';

const Login = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const nextPath = safeNextPath(new URLSearchParams(location.search).get('next'));
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const [verificationRequired, setVerificationRequired] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState('');
  const [resendError, setResendError] = useState('');

  const resetVerificationState = () => {
    setVerificationRequired(false);
    setResendSuccess('');
    setResendError('');
  };

  const handleEmailChange = (event) => {
    const nextEmail = event.target.value;

    setEmail(nextEmail);

    if (!verificationRequired) {
      setVerificationEmail(nextEmail);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setLoading(true);
    setResendSuccess('');
    setResendError('');

    try {
      const result = await login(email.trim(), password);

      if (result.success) {
        resetVerificationState();
        toast.success(t('loginSuccessful'));
        navigate(nextPath);
        return;
      }

      if (result.code === 'EMAIL_NOT_VERIFIED') {
        const accountEmail = result.data?.email || email.trim();

        setVerificationRequired(true);
        setVerificationEmail(accountEmail);
        return;
      }

      setVerificationRequired(false);
      toast.error(result.message || t('loginFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async (event) => {
    event.preventDefault();

    const normalizedEmail = verificationEmail.trim();

    if (!normalizedEmail) {
      setResendError(t('emailRequired'));
      return;
    }

    setResendLoading(true);
    setResendSuccess('');
    setResendError('');

    try {
      await apiClient.post('/auth/resend-verification', {
        email: normalizedEmail
      });

      setResendSuccess(t('resendVerificationSuccess'));
    } catch (error) {
      setResendError(t('resendVerificationError'));
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <Container maxWidth="sm">
      <Box
        sx={{
          mt: 8,
          mb: 8,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}
      >
        <Paper elevation={3} sx={{ p: { xs: 3, sm: 4 }, width: '100%' }}>
          <Typography variant="h4" align="center" gutterBottom>
            {t('login')}
          </Typography>

          <Box component="form" onSubmit={handleSubmit} sx={{ mt: 3 }}>
            <TextField
              fullWidth
              label={t('email')}
              type="email"
              value={email}
              onChange={handleEmailChange}
              margin="normal"
              autoComplete="email"
              required
            />

            <TextField
              fullWidth
              label={t('password')}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              margin="normal"
              autoComplete="current-password"
              required
            />

            <Button
              type="submit"
              fullWidth
              variant="contained"
              sx={{ mt: 3, mb: 2, minHeight: 44 }}
              disabled={loading || resendLoading}
            >
              {loading ? (
                <>
                  <CircularProgress
                    size={20}
                    color="inherit"
                    sx={{ me: 1 }}
                  />
                  {t('signingIn')}
                </>
              ) : (
                t('login')
              )}
            </Button>

            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 1
              }}
            >
              <Link component={RouterLink} to="/register" variant="body2">
                {t('dontHaveAccount')} {t('register')}
              </Link>

              <Link
                component={RouterLink}
                to="/forgot-password"
                variant="body2"
              >
                {t('forgotPassword')}
              </Link>
            </Box>
          </Box>

          {verificationRequired && (
            <Box
              component="form"
              onSubmit={handleResendVerification}
              sx={{
                mt: 4,
                pt: 3,
                borderTop: 1,
                borderColor: 'divider'
              }}
            >
              <Alert severity="warning" sx={{ mb: 2 }}>
                <Typography variant="subtitle1" fontWeight="bold">
                  {t('emailVerificationRequired')}
                </Typography>

                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {t('emailNotVerified')}
                </Typography>
              </Alert>

              {resendSuccess && (
                <Alert severity="success" sx={{ mb: 2 }}>
                  {resendSuccess}
                </Alert>
              )}

              {resendError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {resendError}
                </Alert>
              )}

              <TextField
                fullWidth
                required
                type="email"
                label={t('emailAddress')}
                value={verificationEmail}
                onChange={(event) => {
                  setVerificationEmail(event.target.value);
                  setResendSuccess('');
                  setResendError('');
                }}
                margin="normal"
                autoComplete="email"
                disabled={resendLoading}
              />

              <Button
                type="submit"
                fullWidth
                variant="outlined"
                sx={{ mt: 2, minHeight: 44 }}
                disabled={resendLoading}
              >
                {resendLoading ? (
                  <>
                    <CircularProgress
                      size={20}
                      color="inherit"
                      sx={{ me: 1 }}
                    />
                    {t('resendingVerificationEmail')}
                  </>
                ) : (
                  t('resendVerificationEmail')
                )}
              </Button>
            </Box>
          )}
        </Paper>
      </Box>
    </Container>
  );
};

export default Login;
