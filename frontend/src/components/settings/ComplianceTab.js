import React, { useState } from 'react';
import { Autocomplete, Box, Button, TextField, Typography } from '@mui/material';
import { toast } from 'react-toastify';
import ComplianceReviewBanner from '../ComplianceReviewBanner';
import ComplianceRecords from '../ComplianceRecords';
import ScreeningRuns from '../ScreeningRuns';
import adminService from '../../services/adminService';
import { reportError } from '../../services/errorReporter';
import { countryName, countryOptions } from '../../utils/countries';
import { formatDate } from '../../utils/dateFormat';
import { loadPublicSettings } from '../../services/publicSettings';

// The countries the company does not serve, their quarterly review, the
// refusal counts and the sanctions screening runs.
export default function ComplianceTab({ initial, onSaved = () => {} }) {
  const [restrictedCountries, setRestrictedCountries] = useState(initial?.restrictedCountries || []);
  const [complianceReviewedAt, setComplianceReviewedAt] = useState(initial?.reviewedAt || null);
  const [complianceNote, setComplianceNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSaveComplianceSettings = async () => {
    try {
      setSaving(true);
      const response = await adminService.updateComplianceSettings({ restrictedCountries, note: complianceNote.trim() });
      const countries = response.data?.restrictedCountries || restrictedCountries;
      const reviewedAt = response.data?.reviewedAt || new Date().toISOString();
      setRestrictedCountries(countries);
      setComplianceReviewedAt(reviewedAt);
      setComplianceNote('');
      onSaved({ restrictedCountries: countries, reviewedAt });
      // The forms read the list from the public settings; the current copy
      // stays in use until the new one arrives.
      loadPublicSettings({ fresh: true });
      toast.success('Compliance settings saved successfully');
    } catch (error) {
      reportError('frontend.error', error);
      toast.error(error.response?.data?.message || 'Failed to save compliance settings');
    } finally {
      setSaving(false);
    }
  };

  // A review that changed nothing: keeps the date and the note.
  const handleRecordComplianceReview = async () => {
    try {
      setSaving(true);
      const response = await adminService.recordComplianceReview(complianceNote.trim());
      const reviewedAt = response.data?.reviewedAt || new Date().toISOString();
      setComplianceReviewedAt(reviewedAt);
      setComplianceNote('');
      onSaved({ restrictedCountries, reviewedAt });
      toast.success('Review recorded');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to record the review');
      reportError('frontend.error', error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Excluded countries</Typography>
      <ComplianceReviewBanner showLink={false} refreshKey={complianceReviewedAt} />
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Requests from these countries are refused on the consultation request, quick inquiry and
        &quot;Join our network&quot; forms. Nothing that identifies the person is stored: only the date, the form
        and the country of each refusal are counted. The policy excludes countries under comprehensive U.S.
        sanctions (OFAC) or a U.S. State Department Level 4 &quot;Do Not Travel&quot; advisory, and promises a
        review of the list at least every three months. Saving the list counts as a review; if nothing needs
        to change, record the review without changes.
      </Typography>
      <Autocomplete
        multiple
        options={countryOptions('en').map(option => option.code)}
        value={restrictedCountries}
        onChange={(_event, codes) => setRestrictedCountries(codes)}
        getOptionLabel={code => `${countryName(code, 'en')} (${code})`}
        filterSelectedOptions
        renderInput={params => <TextField {...params} label="Excluded countries" />}
      />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        {restrictedCountries.length} countries excluded
        {complianceReviewedAt ? ` · last reviewed ${formatDate(complianceReviewedAt)}` : ''}
      </Typography>
      <TextField
        label="What did you check? (optional)"
        placeholder="For example: compared with the OFAC programs and the State Department Level 4 advisories"
        value={complianceNote}
        onChange={e => setComplianceNote(e.target.value)}
        fullWidth
        multiline
        minRows={2}
        inputProps={{ maxLength: 1000 }}
        sx={{ mt: 2 }}
      />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 2 }}>
        <Button variant="contained" color="primary" onClick={handleSaveComplianceSettings} disabled={saving}>
          {saving ? 'Saving...' : 'Save Compliance Settings'}
        </Button>
        <Button variant="outlined" onClick={handleRecordComplianceReview} disabled={saving}>
          Record review without changes
        </Button>
      </Box>
      <ComplianceRecords refreshKey={complianceReviewedAt} />
      <ScreeningRuns />
    </Box>
  );
}
