// Warns administrators when the daily sanctions check found possible
// matches that nobody has reviewed yet, with a link to each person's page.

import React, { useEffect, useState } from 'react';
import { Alert, Box, Link } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import adminService from '../services/adminService';

export const PAGES = { trainer: '/admin/trainers', consultant: '/admin/consultants', client: '/admin/consultation-requests' };
const TYPE_KEYS = { trainer: 'screeningTypeTrainer', consultant: 'screeningTypeConsultant', client: 'screeningTypeClient' };

const ScreeningAlertsBanner = () => {
  const { t } = useTranslation();
  const [pending, setPending] = useState([]);

  useEffect(() => {
    let active = true;
    adminService.getScreeningsPendingReview()
      .then(res => { if (active) setPending(res.data || []); })
      .catch(() => { if (active) setPending([]); });
    return () => { active = false; };
  }, []);

  if (!pending.length) return null;
  return (
    <Alert severity="error" sx={{ my: 2 }}>
      {t('screeningReviewDue')}
      <Box component="ul" sx={{ my: 0.5, pl: 3 }}>
        {pending.map(item => (
          <li key={`${item.subjectType}-${item.subject}`}>
            <Link component={RouterLink} to={PAGES[item.subjectType]}>{item.name}</Link>
            {` (${t(TYPE_KEYS[item.subjectType])}) · ${item.matches}`}
          </li>
        ))}
      </Box>
    </Alert>
  );
};

export default ScreeningAlertsBanner;
