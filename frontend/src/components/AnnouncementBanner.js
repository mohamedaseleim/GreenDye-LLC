import { reportError } from '../services/errorReporter';
import React, { useState, useEffect } from 'react';
import { Alert, IconButton, Box, Collapse } from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import apiClient from '../services/apiClient';
import { useTranslation } from 'react-i18next'; // استيراد useTranslation لدعم تعدد اللغات

const AnnouncementBanner = ({ userRole = 'all' }) => {
  const { i18n, t } = useTranslation(); // الحصول على كائن i18n لمعرفة اللغة الحالية
  const [announcements, setAnnouncements] = useState([]);
  const [closedAnnouncements, setClosedAnnouncements] = useState([]);

  useEffect(() => {
    fetchActiveAnnouncements();
    // Load closed announcements from localStorage
    try {
      const closed = JSON.parse(localStorage.getItem('closedAnnouncements') || '[]');
      setClosedAnnouncements(closed);
    } catch (error) {
      reportError('frontend.error', error);
      setClosedAnnouncements([]);
    }
  }, []);

  const fetchActiveAnnouncements = async () => {
    try {
      const response = await apiClient.get(`${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/announcements/active`);
      setAnnouncements(response.data.data || []);
    } catch (error) {
      reportError('frontend.error', error);
    }
  };

  const handleClose = (announcementId) => {
    const newClosed = [...closedAnnouncements, announcementId];
    setClosedAnnouncements(newClosed);
    localStorage.setItem('closedAnnouncements', JSON.stringify(newClosed));
  };

  // دالة معدلة لاستخدام اللغة الحالية من i18n
  const getLocalizedText = (textObject) => {
    if (!textObject) return '';
    // الأولوية للغة الحالية، ثم الإنجليزية كبديل، ثم أي لغة متوفرة
    return textObject[i18n.language] || textObject.en || textObject.ar || textObject.fr || '';
  };

  const getSeverity = (type) => {
    const severityMap = {
      info: 'info',
      warning: 'warning',
      success: 'success',
      error: 'error',
      maintenance: 'warning'
    };
    return severityMap[type] || 'info';
  };

  // Filter announcements for current user
  const visibleAnnouncements = announcements.filter(announcement => {
    // Check if already closed
    if (closedAnnouncements.includes(announcement._id)) return false;
    
    // Check target audience
    if (announcement.targetAudience.includes('all')) return true;
    if (announcement.targetAudience.includes(userRole)) return true;
    
    return false;
  });

  if (visibleAnnouncements.length === 0) return null;

  return (
    <Box sx={{ width: '100%' }}>
      {visibleAnnouncements.map((announcement) => (
        <Collapse key={announcement._id} in={true}>
          <Alert
            severity={getSeverity(announcement.type)}
            sx={{ 
              mb: 1,
              borderRadius: 0,
              '& .MuiAlert-message': { width: '100%' }
            }}
            action={
              announcement.dismissible && (
                <IconButton
                  aria-label={t('close')}
                  color="inherit"
                  size="small"
                  onClick={() => handleClose(announcement._id)}
                >
                  <CloseIcon fontSize="inherit" />
                </IconButton>
              )
            }
          >
            <strong>{getLocalizedText(announcement.title)}</strong>
            {announcement.content && (
              <Box sx={{ mt: 0.5 }}>
                {getLocalizedText(announcement.content)}
              </Box>
            )}
          </Alert>
        </Collapse>
      ))}
    </Box>
  );
};

export default AnnouncementBanner;
