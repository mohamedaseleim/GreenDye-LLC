import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Container,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Grid,
  IconButton,
  InputLabel,
  Link as MuiLink,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography
} from '@mui/material';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/apiClient';
import { useLanguage } from '../contexts/LanguageContext';
import CountrySelect from '../components/CountrySelect';
import useRestrictedCountries from '../hooks/useRestrictedCountries';
import { countryOptions } from '../utils/countries';
import { localized } from '../utils/localizedContent';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// The same choices as backend/utils/networkApplication.js.
export const SECTORS = [
  'agriculture', 'food', 'industry', 'energy', 'water', 'environment',
  'health', 'education', 'government', 'ngo', 'finance', 'trade',
  'technology', 'construction', 'tourism', 'other'
];
export const LANGUAGE_CODES = [
  'ar', 'en', 'fr', 'es', 'pt', 'de', 'it', 'ru', 'tr', 'fa', 'ur', 'hi',
  'bn', 'zh', 'ja', 'ko', 'ms', 'id', 'sw', 'ha', 'yo', 'am', 'so', 'wo'
];
const LEVELS = ['basic', 'intermediate', 'advanced', 'native'];
export const DECLARATIONS = ['accurate', 'verificationConsent', 'sanctionsDeclaration', 'codeOfConduct', 'privacy'];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_CERTIFICATES = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+[1-9]\d{6,14}$/;

const STEPS = ['join_stepPersonal', 'join_stepProfile', 'join_stepCoverage', 'join_stepDocuments', 'join_stepDeclarations'];

// Which step holds a field named by the server, so the visitor is taken
// back to it.
const FIELD_STEP = {
  fullName: 0, email: 0, phone: 0, countryOfResidence: 0, city: 0, linkedinUrl: 0,
  applicationType: 1, professionalTitle: 1, highestQualification: 1, specialization: 1,
  services: 1, sectors: 1, yearsOfExperience: 1, bio: 1, languages: 1,
  coverageCountries: 2, deliveryMode: 2, availableDaysPerMonth: 2, expectedRate: 2,
  cv: 3, certificates: 3, references: 3,
  declarations: 4
};

const emptyForm = () => ({
  fullName: '', email: '', phone: '', countryOfResidence: '', city: '', linkedinUrl: '',
  applicationType: '', professionalTitle: '', highestQualification: '', specialization: '',
  services: [], sectors: [], yearsOfExperience: '', bio: '',
  languages: [{ language: '', level: '' }],
  coverageCountries: [], deliveryMode: '', availableDaysPerMonth: '',
  rateAmount: '', rateUnit: 'day',
  cv: null, certificates: [],
  references: [{ name: '', organization: '', email: '' }, { name: '', organization: '', email: '' }],
  declarations: Object.fromEntries(DECLARATIONS.map(key => [key, false])),
  companyWebsite: ''
});

const languageName = (code, language) => {
  try {
    return new Intl.DisplayNames([language], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
};

const fileProblem = (file, types) => {
  if (!types.includes(file.type)) return 'join_errFileType';
  if (file.size > MAX_FILE_BYTES) return 'join_errFileSize';
  return null;
};

// Client-side checks for one step. The server checks everything again.
export const validateStep = (step, form, restricted = []) => {
  const errors = {};
  const need = (field, ok) => { if (!ok) errors[field] = 'join_errRequired'; };
  if (step === 0) {
    need('fullName', form.fullName.trim().length >= 2);
    if (!EMAIL.test(form.email.trim())) errors.email = 'join_errEmail';
    if (!PHONE.test(form.phone.replace(/[\s()-]/g, ''))) errors.phone = 'join_errPhone';
    need('countryOfResidence', form.countryOfResidence);
    if (restricted.includes(form.countryOfResidence)) errors.countryOfResidence = 'join_errCountry';
    need('city', form.city.trim().length >= 2);
    if (form.linkedinUrl && !/^https:\/\/([a-z0-9-]+\.)*linkedin\.com\//i.test(form.linkedinUrl.trim())) {
      errors.linkedinUrl = 'join_errLinkedin';
    }
  }
  if (step === 1) {
    need('applicationType', form.applicationType);
    need('professionalTitle', form.professionalTitle.trim().length >= 2);
    need('highestQualification', form.highestQualification.trim().length >= 2);
    need('specialization', form.specialization.trim().length >= 2);
    need('services', form.services.length > 0);
    const years = Number(form.yearsOfExperience);
    if (form.yearsOfExperience === '' || !Number.isInteger(years) || years < 0 || years > 60) {
      errors.yearsOfExperience = 'join_errYears';
    }
    const bio = form.bio.trim();
    if (bio.length < 50 || bio.length > 1000) errors.bio = 'join_errBio';
    const languages = form.languages;
    const codes = languages.map(item => item.language);
    if (!languages.length || languages.some(item => !item.language || !item.level)
      || new Set(codes).size !== codes.length) {
      errors.languages = 'join_errLanguages';
    }
  }
  if (step === 2) {
    need('coverageCountries', form.coverageCountries.length > 0);
    need('deliveryMode', form.deliveryMode);
    if (form.availableDaysPerMonth !== '') {
      const days = Number(form.availableDaysPerMonth);
      if (!Number.isInteger(days) || days < 1 || days > 31) errors.availableDaysPerMonth = 'join_errDays';
    }
    if (form.rateAmount !== '') {
      const amount = Number(form.rateAmount);
      if (!Number.isFinite(amount) || amount < 1 || amount > 100000) errors.expectedRate = 'join_errRate';
    }
  }
  if (step === 3) {
    if (!form.cv) errors.cv = 'join_errCv';
    else if (fileProblem(form.cv, ['application/pdf'])) errors.cv = fileProblem(form.cv, ['application/pdf']);
    const certificateError = form.certificates
      .map(file => fileProblem(file, ['application/pdf', 'image/jpeg', 'image/png']))
      .find(Boolean);
    if (form.certificates.length > MAX_CERTIFICATES) errors.certificates = 'join_errCertificateCount';
    else if (certificateError) errors.certificates = certificateError;
    const references = form.references;
    const emails = references.map(item => item.email.trim().toLowerCase());
    if (references.some(item => item.name.trim().length < 2 || item.organization.trim().length < 2 || !EMAIL.test(item.email.trim()))) {
      errors.references = 'join_errReferences';
    } else if (emails[0] === emails[1] || emails.includes(form.email.trim().toLowerCase())) {
      errors.references = 'join_errReferencesDistinct';
    }
  }
  if (step === 4) {
    if (DECLARATIONS.some(key => !form.declarations[key])) errors.declarations = 'join_errDeclarations';
  }
  return errors;
};

// The JSON part of the submission.
export const buildPayload = (form, language, startedAt) => ({
  fullName: form.fullName.trim(),
  email: form.email.trim(),
  phone: form.phone.replace(/[\s()-]/g, ''),
  countryOfResidence: form.countryOfResidence,
  city: form.city.trim(),
  linkedinUrl: form.linkedinUrl.trim(),
  preferredLanguage: language,
  applicationType: form.applicationType,
  professionalTitle: form.professionalTitle.trim(),
  highestQualification: form.highestQualification.trim(),
  specialization: form.specialization.trim(),
  services: form.services,
  sectors: form.sectors,
  yearsOfExperience: Number(form.yearsOfExperience),
  bio: form.bio.trim(),
  languages: form.languages,
  coverageCountries: form.coverageCountries,
  deliveryMode: form.deliveryMode,
  availableDaysPerMonth: form.availableDaysPerMonth === '' ? '' : Number(form.availableDaysPerMonth),
  expectedRate: form.rateAmount === '' ? '' : { amount: Number(form.rateAmount), unit: form.rateUnit },
  references: form.references.map(item => ({
    name: item.name.trim(),
    organization: item.organization.trim(),
    email: item.email.trim()
  })),
  declarations: form.declarations,
  companyWebsite: form.companyWebsite,
  formStartedAt: startedAt
});

// A message in the visitor's language for a failed submission, and the
// step to show.
export const submitErrorOf = error => {
  const status = error?.response?.status;
  const body = error?.response?.data || {};
  if (status === 403 && body.code === 'RESTRICTED_COUNTRY') return { key: 'join_errCountry', step: 0 };
  if (status === 409 && body.code === 'DUPLICATE_APPLICATION') return { key: 'join_errDuplicate', step: 0 };
  if (status === 429) return { key: 'join_errRateLimit' };
  if (status === 400 && body.field) {
    const root = String(body.field).split('.')[0];
    if (/5 MB/.test(body.message || '')) return { key: 'join_errFileSize', step: 3 };
    if (root in FIELD_STEP) return { key: 'join_errServerField', step: FIELD_STEP[root] };
  }
  return { key: 'join_errSubmit' };
};

const compliancePolicyLink = (t, text) => (
  <MuiLink component={Link} to="/where-we-work" target="_blank" rel="noopener">{text || t('compliancePolicyLink')}</MuiLink>
);

export default function JoinNetwork() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const restricted = useRestrictedCountries();
  const [form, setForm] = useState(emptyForm);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [services, setServices] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState(null);
  const startedAt = useRef(Date.now());
  const heading = useRef(null);

  useEffect(() => {
    let active = true;
    apiClient.get(`${API_URL}/api/consulting/services`)
      .then(r => { if (active) setServices(r.data?.data || []); })
      .catch(() => { if (active) setServices([]); });
    return () => { active = false; };
  }, []);

  const set = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => ({ ...prev, [field]: undefined }));
  };

  const coverageOptions = useMemo(
    () => countryOptions(language).filter(option => !restricted.includes(option.code)),
    [language, restricted]
  );
  const residenceRestricted = Boolean(form.countryOfResidence) && restricted.includes(form.countryOfResidence);

  const showStep = next => {
    setStep(next);
    setTimeout(() => heading.current?.focus(), 0);
  };

  const next = () => {
    const found = validateStep(step, form, restricted);
    setErrors(found);
    if (Object.keys(found).length === 0) showStep(step + 1);
  };

  const submit = async () => {
    const found = validateStep(4, form, restricted);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const body = new FormData();
      body.append('data', JSON.stringify(buildPayload(form, language, startedAt.current)));
      body.append('cv', form.cv);
      form.certificates.forEach(file => body.append('certificates', file));
      const response = await apiClient.post(`${API_URL}/api/network-applications`, body, { timeout: 120000 });
      setResult(response.data?.data || {});
      window.scrollTo?.(0, 0);
    } catch (error) {
      const problem = submitErrorOf(error);
      setSubmitError(t(problem.key));
      if (problem.step !== undefined && problem.step !== step) showStep(problem.step);
    } finally {
      setSubmitting(false);
    }
  };

  const err = field => (errors[field] ? t(errors[field]) : undefined);

  if (result) {
    return (
      <Container maxWidth="md" sx={{ py: 6 }}>
        <Paper sx={{ p: { xs: 3, md: 5 } }}>
          <Typography variant="h4" component="h1" gutterBottom>{t('join_successTitle')}</Typography>
          {result.applicationNumber && (
            <Typography sx={{ mb: 2 }}>
              {t('join_successNumber')} <strong dir="ltr">{result.applicationNumber}</strong>
            </Typography>
          )}
          <Typography sx={{ mb: 2 }}>{t('join_successBody')}</Typography>
          <MuiLink component={Link} to="/how-we-select-experts">{t('join_selectionLink')}</MuiLink>
        </Paper>
      </Container>
    );
  }

  const updateLanguage = (index, field, value) => {
    set('languages', form.languages.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };
  const updateReference = (index, field, value) => {
    set('references', form.references.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  return (
    <Container maxWidth="md" sx={{ py: 6 }}>
      <Typography variant="h4" component="h1" gutterBottom>{t('join_title')}</Typography>
      <Typography color="text.secondary" sx={{ mb: 1 }}>{t('join_intro')}</Typography>
      <Typography sx={{ mb: 3 }}>
        <MuiLink component={Link} to="/how-we-select-experts">{t('join_selectionLink')}</MuiLink>
      </Typography>

      <Stepper activeStep={step} alternativeLabel sx={{ mb: 3, display: { xs: 'none', sm: 'flex' } }}>
        {STEPS.map(key => <Step key={key}><StepLabel>{t(key)}</StepLabel></Step>)}
      </Stepper>

      <Paper component="form" noValidate onSubmit={event => { event.preventDefault(); if (step < 4) next(); else submit(); }} sx={{ p: { xs: 2, md: 4 } }}>
        <Typography variant="h6" component="h2" tabIndex={-1} ref={heading} sx={{ mb: 2, outline: 'none' }}>
          {t('join_stepCount', { current: step + 1, total: STEPS.length })} · {t(STEPS[step])}
        </Typography>

        {/* Bot check: bots that fill every field in the page are ignored.
            display:none keeps browser autofill out of it (an off-screen
            "Company website" field was being autofilled, so real
            applications were dropped). The name and label give autofill
            nothing to match, and one-time-code is never filled from
            saved addresses. */}
        <Box aria-hidden="true" sx={{ display: 'none' }}>
          <TextField label="Leave this field empty" name="hp_leave_empty" value={form.companyWebsite} onChange={e => set('companyWebsite', e.target.value)} inputProps={{ tabIndex: -1, autoComplete: 'one-time-code', 'data-testid': 'bot-check' }} />
        </Box>

        {step === 0 && (
          <Grid container spacing={2}>
            <Grid item xs={12}><TextField fullWidth required label={t('join_fullName')} value={form.fullName} onChange={e => set('fullName', e.target.value)} error={!!errors.fullName} helperText={err('fullName')} inputProps={{ maxLength: 120, autoComplete: 'name' }} /></Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required type="email" label={t('join_email')} value={form.email} onChange={e => set('email', e.target.value)} error={!!errors.email} helperText={err('email') || t('join_emailHelp')} inputProps={{ maxLength: 254, autoComplete: 'email', dir: 'ltr' }} /></Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required type="tel" label={t('join_phone')} value={form.phone} onChange={e => set('phone', e.target.value)} error={!!errors.phone} helperText={err('phone') || t('join_phoneHelp')} inputProps={{ maxLength: 20, autoComplete: 'tel', dir: 'ltr' }} /></Grid>
            <Grid item xs={12} sm={6}>
              <CountrySelect id="countryOfResidence" value={form.countryOfResidence} onChange={code => set('countryOfResidence', code)} language={language} label={t('join_countryOfResidence')} required error={!!errors.countryOfResidence && !residenceRestricted} helperText={residenceRestricted ? undefined : err('countryOfResidence')} />
            </Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required label={t('join_city')} value={form.city} onChange={e => set('city', e.target.value)} error={!!errors.city} helperText={err('city')} inputProps={{ maxLength: 100 }} /></Grid>
            {residenceRestricted && (
              <Grid item xs={12}>
                <Alert severity="warning">{t('join_errCountry')} {compliancePolicyLink(t)}</Alert>
              </Grid>
            )}
            <Grid item xs={12}><TextField fullWidth label={t('join_linkedin')} placeholder="https://www.linkedin.com/in/..." value={form.linkedinUrl} onChange={e => set('linkedinUrl', e.target.value)} error={!!errors.linkedinUrl} helperText={err('linkedinUrl') || t('join_optional')} inputProps={{ maxLength: 300, dir: 'ltr' }} /></Grid>
          </Grid>
        )}

        {step === 1 && (
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <FormControl required error={!!errors.applicationType}>
                <FormLabel id="applicationType-label">{t('join_applicationType')}</FormLabel>
                <RadioGroup row aria-labelledby="applicationType-label" value={form.applicationType} onChange={e => set('applicationType', e.target.value)}>
                  {['trainer', 'consultant', 'both'].map(value => <FormControlLabel key={value} value={value} control={<Radio />} label={t(`join_type_${value}`)} />)}
                </RadioGroup>
                {errors.applicationType && <FormHelperText>{err('applicationType')}</FormHelperText>}
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required label={t('join_professionalTitle')} value={form.professionalTitle} onChange={e => set('professionalTitle', e.target.value)} error={!!errors.professionalTitle} helperText={err('professionalTitle')} inputProps={{ maxLength: 150 }} /></Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required type="number" label={t('join_yearsOfExperience')} value={form.yearsOfExperience} onChange={e => set('yearsOfExperience', e.target.value)} error={!!errors.yearsOfExperience} helperText={err('yearsOfExperience')} inputProps={{ min: 0, max: 60, step: 1 }} /></Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required label={t('join_highestQualification')} value={form.highestQualification} onChange={e => set('highestQualification', e.target.value)} error={!!errors.highestQualification} helperText={err('highestQualification')} inputProps={{ maxLength: 150 }} /></Grid>
            <Grid item xs={12} sm={6}><TextField fullWidth required label={t('join_specialization')} value={form.specialization} onChange={e => set('specialization', e.target.value)} error={!!errors.specialization} helperText={err('specialization')} inputProps={{ maxLength: 150 }} /></Grid>
            <Grid item xs={12}>
              <Autocomplete
                multiple
                id="services"
                options={services.map(service => service.slug)}
                getOptionLabel={slug => localized(services.find(service => service.slug === slug)?.name, language) || slug}
                value={form.services}
                onChange={(_e, value) => set('services', value)}
                renderInput={params => <TextField {...params} required label={t('join_services')} error={!!errors.services} helperText={err('services')} />}
              />
            </Grid>
            <Grid item xs={12}>
              <Autocomplete
                multiple
                id="sectors"
                options={SECTORS}
                getOptionLabel={value => t(`join_sector_${value}`)}
                value={form.sectors}
                onChange={(_e, value) => set('sectors', value)}
                renderInput={params => <TextField {...params} label={t('join_sectors')} helperText={t('join_optional')} />}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField fullWidth required multiline minRows={4} label={t('join_bio')} value={form.bio} onChange={e => set('bio', e.target.value)} error={!!errors.bio} helperText={err('bio') || t('join_bioHelp', { count: form.bio.trim().length })} inputProps={{ maxLength: 1000 }} />
            </Grid>
            <Grid item xs={12}>
              <FormControl fullWidth required error={!!errors.languages} component="fieldset">
                <FormLabel component="legend">{t('join_languages')}</FormLabel>
                <Stack spacing={1} sx={{ mt: 1 }}>
                  {form.languages.map((item, index) => (
                    <Stack key={index} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                      <FormControl fullWidth size="small">
                        <InputLabel id={`language-${index}`}>{t('join_language')}</InputLabel>
                        <Select labelId={`language-${index}`} label={t('join_language')} value={item.language} onChange={e => updateLanguage(index, 'language', e.target.value)}>
                          {LANGUAGE_CODES.map(code => <MenuItem key={code} value={code}>{languageName(code, language)}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl fullWidth size="small">
                        <InputLabel id={`level-${index}`}>{t('join_level')}</InputLabel>
                        <Select labelId={`level-${index}`} label={t('join_level')} value={item.level} onChange={e => updateLanguage(index, 'level', e.target.value)}>
                          {LEVELS.map(level => <MenuItem key={level} value={level}>{t(`join_level_${level}`)}</MenuItem>)}
                        </Select>
                      </FormControl>
                      {form.languages.length > 1 && (
                        <IconButton aria-label={t('join_removeLanguage')} onClick={() => set('languages', form.languages.filter((_x, i) => i !== index))}>×</IconButton>
                      )}
                    </Stack>
                  ))}
                </Stack>
                {form.languages.length < 8 && (
                  <Box><Button size="small" sx={{ mt: 1 }} onClick={() => set('languages', [...form.languages, { language: '', level: '' }])}>{t('join_addLanguage')}</Button></Box>
                )}
                {errors.languages && <FormHelperText>{err('languages')}</FormHelperText>}
              </FormControl>
            </Grid>
          </Grid>
        )}

        {step === 2 && (
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <Autocomplete
                multiple
                id="coverageCountries"
                options={coverageOptions}
                getOptionLabel={option => option.name}
                isOptionEqualToValue={(option, current) => option.code === current.code}
                value={coverageOptions.filter(option => form.coverageCountries.includes(option.code))}
                onChange={(_e, value) => set('coverageCountries', value.map(option => option.code))}
                renderInput={params => <TextField {...params} required label={t('join_coverageCountries')} error={!!errors.coverageCountries} helperText={err('coverageCountries') || t('join_coverageHelp')} />}
              />
            </Grid>
            <Grid item xs={12}>
              <FormControl required error={!!errors.deliveryMode}>
                <FormLabel id="deliveryMode-label">{t('join_deliveryMode')}</FormLabel>
                <RadioGroup row aria-labelledby="deliveryMode-label" value={form.deliveryMode} onChange={e => set('deliveryMode', e.target.value)}>
                  {['remote', 'onsite', 'both'].map(value => <FormControlLabel key={value} value={value} control={<Radio />} label={t(`join_delivery_${value}`)} />)}
                </RadioGroup>
                {errors.deliveryMode && <FormHelperText>{err('deliveryMode')}</FormHelperText>}
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={4}><TextField fullWidth type="number" label={t('join_availableDays')} value={form.availableDaysPerMonth} onChange={e => set('availableDaysPerMonth', e.target.value)} error={!!errors.availableDaysPerMonth} helperText={err('availableDaysPerMonth') || t('join_optional')} inputProps={{ min: 1, max: 31, step: 1 }} /></Grid>
            <Grid item xs={7} sm={4}><TextField fullWidth type="number" label={t('join_expectedRate')} value={form.rateAmount} onChange={e => set('rateAmount', e.target.value)} error={!!errors.expectedRate} helperText={err('expectedRate') || t('join_optional')} inputProps={{ min: 1, max: 100000, step: 1 }} /></Grid>
            <Grid item xs={5} sm={4}>
              <FormControl fullWidth>
                <InputLabel id="rateUnit-label">{t('join_rateUnit')}</InputLabel>
                <Select labelId="rateUnit-label" label={t('join_rateUnit')} value={form.rateUnit} onChange={e => set('rateUnit', e.target.value)}>
                  <MenuItem value="hour">{t('join_rate_hour')}</MenuItem>
                  <MenuItem value="day">{t('join_rate_day')}</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        )}

        {step === 3 && (
          <Stack spacing={3}>
            <FormControl required error={!!errors.cv}>
              <FormLabel>{t('join_cv')}</FormLabel>
              <Box sx={{ mt: 1 }}>
                <Button variant="outlined" component="label">
                  {t('join_chooseFile')}
                  <input hidden type="file" accept="application/pdf,.pdf" data-testid="cv-input" onChange={e => set('cv', e.target.files?.[0] || null)} />
                </Button>
                <Typography component="span" sx={{ mx: 2 }} dir="auto">{form.cv ? form.cv.name : t('join_noFile')}</Typography>
              </Box>
              <FormHelperText>{err('cv') || t('join_cvHelp')}</FormHelperText>
            </FormControl>

            <FormControl error={!!errors.certificates}>
              <FormLabel>{t('join_certificates')}</FormLabel>
              <Box sx={{ mt: 1 }}>
                <Button variant="outlined" component="label">
                  {t('join_chooseFiles')}
                  <input hidden multiple type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" data-testid="certificates-input" onChange={e => set('certificates', Array.from(e.target.files || []))} />
                </Button>
                <Typography component="span" sx={{ mx: 2 }} dir="auto">
                  {form.certificates.length ? form.certificates.map(file => file.name).join(', ') : t('join_noFile')}
                </Typography>
              </Box>
              <FormHelperText>{err('certificates') || t('join_certificatesHelp')}</FormHelperText>
            </FormControl>

            <FormControl required error={!!errors.references} component="fieldset">
              <FormLabel component="legend">{t('join_references')}</FormLabel>
              <FormHelperText sx={{ mx: 0 }}>{t('join_referencesHelp')}</FormHelperText>
              {form.references.map((item, index) => (
                <Grid container spacing={1} key={index} sx={{ mt: 0.5 }}>
                  <Grid item xs={12}><Typography variant="subtitle2">{t('join_referenceNumber', { number: index + 1 })}</Typography></Grid>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" required label={t('join_referenceName')} value={item.name} onChange={e => updateReference(index, 'name', e.target.value)} inputProps={{ maxLength: 120 }} /></Grid>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" required label={t('join_referenceOrganization')} value={item.organization} onChange={e => updateReference(index, 'organization', e.target.value)} inputProps={{ maxLength: 150 }} /></Grid>
                  <Grid item xs={12} sm={4}><TextField fullWidth size="small" required type="email" label={t('join_referenceEmail')} value={item.email} onChange={e => updateReference(index, 'email', e.target.value)} inputProps={{ maxLength: 254, dir: 'ltr' }} /></Grid>
                </Grid>
              ))}
              {errors.references && <FormHelperText>{err('references')}</FormHelperText>}
            </FormControl>
          </Stack>
        )}

        {step === 4 && (
          <FormControl required error={!!errors.declarations} component="fieldset">
            <FormLabel component="legend" sx={{ mb: 1 }}>{t('join_declarationsIntro')}</FormLabel>
            {DECLARATIONS.map(key => (
              <FormControlLabel
                key={key}
                sx={{ alignItems: 'flex-start', mb: 1 }}
                control={<Checkbox sx={{ pt: 0.25 }} checked={form.declarations[key]} onChange={e => set('declarations', { ...form.declarations, [key]: e.target.checked })} />}
                label={(
                  <span>
                    {t(`join_decl_${key}`)}
                    {key === 'sanctionsDeclaration' && <> {compliancePolicyLink(t)}</>}
                    {key === 'codeOfConduct' && <> <MuiLink component={Link} to="/how-we-select-experts" target="_blank" rel="noopener">{t('join_codeLink')}</MuiLink></>}
                    {key === 'privacy' && <> <MuiLink component={Link} to="/privacy" target="_blank" rel="noopener">{t('join_privacyLink')}</MuiLink></>}
                  </span>
                )}
              />
            ))}
            {errors.declarations && <FormHelperText>{err('declarations')}</FormHelperText>}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{t('join_noSensitiveData')}</Typography>
          </FormControl>
        )}

        {submitError && <Alert severity="error" sx={{ mt: 3 }}>{submitError}</Alert>}

        <Stack direction="row" justifyContent="space-between" sx={{ mt: 4 }}>
          <Button disabled={step === 0 || submitting} onClick={() => showStep(step - 1)}>{t('join_back')}</Button>
          {step < 4
            ? <Button type="submit" variant="contained" disabled={step === 0 && residenceRestricted}>{t('join_next')}</Button>
            : <Button type="submit" variant="contained" disabled={submitting}>{submitting ? t('join_submitting') : t('join_submit')}</Button>}
        </Stack>
      </Paper>
    </Container>
  );
}
