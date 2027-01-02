import React, { useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Container, Paper, Tab, Tabs, Typography } from '@mui/material';
import {
  Settings as SettingsIcon,
  Email as EmailIcon,
  Notifications as NotificationsIcon,
  Language as LanguageIcon,
  VpnKey as ApiKeyIcon,
  Public as PublicIcon
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import adminService from '../services/adminService';
import GeneralSettingsTab from '../components/settings/GeneralSettingsTab';
import EmailTemplatesTab from '../components/settings/EmailTemplatesTab';
import AlertsTab from '../components/settings/AlertsTab';
import LocalizationTab from '../components/settings/LocalizationTab';
import PartnerApiTab from '../components/settings/PartnerApiTab';
import ComplianceTab from '../components/settings/ComplianceTab';

// "?tab=compliance" (from the review reminder) and the other names open a tab.
export const TABS = ['general', 'emails', 'notifications', 'localization', 'partner-api', 'compliance'];

const startTab = () => {
  const name = new URLSearchParams(window.location.search).get('tab');
  return Math.max(TABS.indexOf(name), 0);
};

const AdminSettings = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState(startTab);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminService.getSettings()
      .then(response => { if (active) setSettings(response.data); })
      .catch(requestError => { if (active) setError(requestError?.response?.data?.message || t('st_loadFailed')); });
    return () => { active = false; };
  }, [t]);

  const update = section => data => setSettings(current => ({ ...current, [section]: data }));

  if (error) return <Container sx={{ mt: 4 }}><Alert severity="error">{error}</Alert></Container>;
  if (!settings) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="60vh">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
      <Typography variant="h4" gutterBottom sx={{ fontWeight: 'bold', color: 'primary.main', mb: 3 }}>
        {t('st_title')}
      </Typography>
      <Paper sx={{ width: '100%' }}>
        <Tabs value={activeTab} onChange={(_event, value) => setActiveTab(value)} variant="scrollable" scrollButtons="auto">
          <Tab value={0} icon={<SettingsIcon />} label={t('st_tabGeneral')} iconPosition="start" />
          <Tab value={1} icon={<EmailIcon />} label={t('st_tabEmails')} iconPosition="start" />
          <Tab value={2} icon={<NotificationsIcon />} label={t('st_tabNotifications')} iconPosition="start" />
          <Tab value={3} icon={<LanguageIcon />} label={t('st_tabLocalization')} iconPosition="start" />
          <Tab value={4} icon={<ApiKeyIcon />} label={t('st_tabPartnerApi')} iconPosition="start" />
          <Tab value={5} icon={<PublicIcon />} label={t('st_tabCompliance')} iconPosition="start" />
        </Tabs>
        <Box sx={{ p: 3 }}>
          {activeTab === 0 && <GeneralSettingsTab initial={settings.general} onSaved={update('general')} />}
          {activeTab === 1 && (
            <EmailTemplatesTab
              catalog={settings.emailCatalog}
              initial={settings.emails}
              siteName={settings.general?.siteName}
              onSaved={update('emails')}
            />
          )}
          {activeTab === 2 && <AlertsTab initial={settings.alerts} contactEmail={settings.general?.contactEmail} onSaved={update('alerts')} />}
          {activeTab === 3 && <LocalizationTab initial={settings.localization} currencies={settings.currencies} onSaved={update('localization')} />}
          {activeTab === 4 && <PartnerApiTab />}
          {activeTab === 5 && <ComplianceTab initial={settings.compliance} onSaved={update('compliance')} />}
        </Box>
      </Paper>
    </Container>
  );
};

export default AdminSettings;
