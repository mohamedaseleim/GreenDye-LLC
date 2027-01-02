// Reminds administrators when the list of excluded countries is due for
// its review (the compliance policy promises one at least every 90 days).

import React, { useEffect, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import adminService from '../services/adminService';

const ComplianceReviewBanner = ({ showLink = true, refreshKey }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let active = true;
    adminService.getComplianceStatus()
      .then(res => { if (active) setStatus(res.data || null); })
      .catch(() => { if (active) setStatus(null); });
    return () => { active = false; };
  }, [refreshKey]);

  if (!status || !status.stale) return null;
  const text = status.daysSinceReview === null
    ? t('complianceReviewNever', { every: status.reviewEveryDays })
    : t('complianceReviewDue', { days: status.daysSinceReview, every: status.reviewEveryDays });
  return (
    <Alert
      severity="warning"
      sx={{ my: 2 }}
      action={showLink ? (
        <Button color="inherit" size="small" component={Link} to="/admin/settings?tab=compliance">
          {t('complianceReviewOpen')}
        </Button>
      ) : undefined}
    >
      {text}
    </Alert>
  );
};

export default ComplianceReviewBanner;
