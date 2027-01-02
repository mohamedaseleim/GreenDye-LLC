import React from 'react';
import { Alert, AlertTitle } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../utils/dateFormat';

// The last encrypted copy to Google Drive (deployment/scripts/offsite-backup.sh),
// so a failure is seen here even if its email does not arrive.
export default function OffsiteBackupStatus({ status }) {
  const { t } = useTranslation();
  if (!status) {
    return <Alert severity="info" sx={{ mb: 3 }}><AlertTitle>{t('ob_title')}</AlertTitle>{t('ob_none')}</Alert>;
  }
  const when = status.finishedAt ? formatDateTime(status.finishedAt) : '—';
  if (!status.ok) {
    return (
      <Alert severity="error" sx={{ mb: 3 }}>
        <AlertTitle>{t('ob_title')}</AlertTitle>
        {t('ob_failed', { when, reason: status.message || '—' })}
      </Alert>
    );
  }
  return (
    <Alert severity={status.stale ? 'warning' : 'success'} sx={{ mb: 3 }}>
      <AlertTitle>{t('ob_title')}</AlertTitle>
      {t('ob_ok', { when, count: status.databaseCopies, days: status.keepDays || 90 })}
      {status.stale && ` ${t('ob_stale')}`}
    </Alert>
  );
}
