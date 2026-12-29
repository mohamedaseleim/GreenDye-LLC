import { reportError } from '../services/errorReporter';
import React, { useState, useEffect } from 'react';
import {
  Container,
  Typography,
  Box,
  Grid,
  TextField,
  Button,
  Paper,
  Card,
  CardContent,
  CircularProgress,
  IconButton,
} from '@mui/material';
import { Email, Phone, LocationOn, Send, Facebook, Twitter, LinkedIn, Instagram, YouTube } from '@mui/icons-material';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/apiClient';
import { getCurrentLang } from '../utils/contentHelpers';
import { localized } from '../utils/localizedContent';

// The server answers in English; show the visitor a message in their
// own language, picked from the status code and the reason given.
export const contactErrorKey = error => {
  const status = error?.response?.status;
  const serverMessage = String(error?.response?.data?.message || '');

  if (status === 429) {
    return 'ct_errRate';
  }

  if (status === 400) {
    if (/valid email/i.test(serverMessage)) {
      return 'ct_errEmail';
    }

    if (/exceed/i.test(serverMessage)) {
      return 'ct_errLength';
    }

    if (/required/i.test(serverMessage)) {
      return 'ct_errRequired';
    }
  }

  return 'ct_error';
};

const Contact = () => {
  const { t, i18n } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });
  const [loading, setLoading] = useState(false);
  const [contentLoading, setContentLoading] = useState(true);
  const [content, setContent] = useState(null);

  useEffect(() => {
    fetchContent();
  }, []);

  const fetchContent = async () => {
    try {
      setContentLoading(true);
      const response = await apiClient.get(`${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/admin/content-settings/public`);
      setContent(response.data.data);
    } catch (error) {
      reportError('frontend.error', error);
      // Fall back to default content if fetch fails
      setContent({
        contactPage: {
          email: 'info@greendye.org',
          phone: '+20 123 456 7890',
          address: 'Cairo, Egypt',
          officeHours: {
            en: 'Sunday - Thursday: 9:00 AM - 6:00 PM',
            ar: 'الأحد - الخميس: 9:00 صباحًا - 6:00 مساءً',
            fr: 'Dimanche - Jeudi: 9h00 - 18h00',
          },
        },
        socialMedia: {
          facebook: '',
          twitter: '',
          linkedin: '',
          instagram: '',
          youtube: '',
        },
      });
    } finally {
      setContentLoading(false);
    }
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      await apiClient.post(`${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/contact`, formData);
      toast.success(t('ct_success'));
      setFormData({ name: '', email: '', subject: '', message: '' });
    } catch (error) {
      toast.error(t(contactErrorKey(error)));
    } finally {
      setLoading(false);
    }
  };

  if (contentLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="60vh">
        <CircularProgress />
      </Box>
    );
  }

  const currentLang = getCurrentLang(i18n);
  const email = content?.contactPage?.email || 'info@greendye.org';
  const phone = content?.contactPage?.phone || '+20 123 456 7890';
  const address = content?.contactPage?.address || 'Cairo, Egypt';
  const officeHours = localized(content?.contactPage?.officeHours, currentLang);
  const socialMedia = content?.socialMedia || {};

  const contactInfo = [
    {
      icon: <Email fontSize="large" />,
      title: t('ct_email'),
      content: email,
      link: `mailto:${email}`,
    },
    {
      icon: <Phone fontSize="large" />,
      title: t('ct_phone'),
      content: phone,
      link: `tel:${phone.replace(/\s/g, '')}`,
    },
    {
      icon: <LocationOn fontSize="large" />,
      title: t('ct_address'),
      content: address,
      link: null,
    },
  ];

  const socialLinks = [
    { name: 'Facebook', icon: <Facebook />, url: socialMedia.facebook },
    { name: 'Twitter', icon: <Twitter />, url: socialMedia.twitter },
    { name: 'LinkedIn', icon: <LinkedIn />, url: socialMedia.linkedin },
    { name: 'Instagram', icon: <Instagram />, url: socialMedia.instagram },
    { name: 'YouTube', icon: <YouTube />, url: socialMedia.youtube },
  ].filter(link => link.url && link.url.trim() !== '');

  return (
    <Box>
      {/* Hero Section */}
      <Box
        sx={{
          bgcolor: 'primary.main',
          color: 'white',
          py: 6,
          textAlign: 'center',
        }}
      >
        <Container maxWidth="md">
          <Typography variant="h2" component="h1" gutterBottom>
            {t('ct_title')}
          </Typography>
          <Typography variant="h6">
            {t('ct_subtitle')}
          </Typography>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: 8 }}>
        <Grid container spacing={6}>
          {/* Contact Form */}
          <Grid item xs={12} md={7}>
            <Paper elevation={3} sx={{ p: 4 }}>
              <Typography variant="h4" component="h2" gutterBottom>
                {t('ct_formTitle')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                {t('ct_formIntro')}
              </Typography>
              <Box component="form" onSubmit={handleSubmit}>
                <TextField
                  fullWidth
                  label={t('ct_name')}
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  margin="normal"
                  required
                />
                <TextField
                  fullWidth
                  label={t('ct_email')}
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  margin="normal"
                  required
                />
                <TextField
                  fullWidth
                  label={t('ct_subject')}
                  name="subject"
                  value={formData.subject}
                  onChange={handleChange}
                  margin="normal"
                  required
                />
                <TextField
                  fullWidth
                  label={t('ct_message')}
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  margin="normal"
                  multiline
                  rows={6}
                  required
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  startIcon={<Send />}
                  sx={{ mt: 3 }}
                  disabled={loading}
                >
                  {loading ? t('ct_sending') : t('ct_send')}
                </Button>
              </Box>
            </Paper>
          </Grid>

          {/* Contact Information */}
          <Grid item xs={12} md={5}>
            <Typography variant="h4" component="h2" gutterBottom>
              {t('ct_infoTitle')}
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
              {t('ct_infoIntro')}
            </Typography>

            {contactInfo.map((info, index) => (
              <Card key={index} sx={{ mb: 2 }}>
                <CardContent>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{ color: 'primary.main' }}>{info.icon}</Box>
                    <Box>
                      <Typography variant="subtitle2" color="text.secondary">
                        {info.title}
                      </Typography>
                      {info.link ? (
                        <Typography
                          component="a"
                          href={info.link}
                          dir="ltr"
                          variant="body1"
                          sx={{ textDecoration: 'none', color: 'primary.main' }}
                        >
                          {info.content}
                        </Typography>
                      ) : (
                        // dir="auto" keeps a Latin street address such as
                        // "1209 Mountain Road" in order on the Arabic page.
                        <Typography variant="body1" dir="auto">{info.content}</Typography>
                      )}
                    </Box>
                  </Box>
                </CardContent>
              </Card>
            ))}

            {/* Office Hours */}
            <Box sx={{ mt: 4, p: 3, bgcolor: 'grey.50', borderRadius: 1 }}>
              <Typography variant="h6" component="h3" gutterBottom>
                {t('ct_hours')}
              </Typography>
              <Typography variant="body2" color="text.secondary" style={{ whiteSpace: 'pre-line' }}>
                {officeHours}
              </Typography>
            </Box>

            {/* Social Media Links */}
            {socialLinks.length > 0 && (
              <Box sx={{ mt: 4, p: 3, bgcolor: 'grey.50', borderRadius: 1 }}>
                <Typography variant="h6" component="h3" gutterBottom>
                  {t('ct_follow')}
                </Typography>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  {socialLinks.map((social) => (
                    <IconButton
                      key={social.name}
                      component="a"
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      sx={{ color: 'primary.main' }}
                      aria-label={social.name}
                    >
                      {social.icon}
                    </IconButton>
                  ))}
                </Box>
              </Box>
            )}
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default Contact;
