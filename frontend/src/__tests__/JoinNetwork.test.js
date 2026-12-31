import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '../i18n';
import JoinNetwork, { DECLARATIONS, buildPayload, submitErrorOf, validateStep } from '../pages/JoinNetwork';
import apiClient from '../services/apiClient';
import { resetRestrictedCountriesCache } from '../hooks/useRestrictedCountries';
import { countryName } from '../utils/countries';

jest.mock('../services/apiClient', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

jest.mock('../contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en' })
}));

const SERVICES = [{ _id: 's1', slug: 'quality-iso', name: { en: 'Quality and ISO systems', ar: 'الجودة' } }];

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/join']}>
      <JoinNetwork />
    </MemoryRouter>
  );

const type = (name, value) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });

const chooseOption = async (comboName, optionName) => {
  const input = screen.getByRole('combobox', { name: comboName });
  fireEvent.change(input, { target: { value: optionName.slice(0, 4) } });
  fireEvent.click(await screen.findByRole('option', { name: optionName }));
};

const chooseSelect = async (comboName, optionName) => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: comboName }));
  const list = await screen.findByRole('listbox');
  fireEvent.click(within(list).getByRole('option', { name: optionName }));
};

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

const fillPersonal = async (country = countryName('SN', 'en')) => {
  type(/Full name/, 'Amina Diallo');
  type(/^Email/, 'amina@example.com');
  fireEvent.change(screen.getByRole('textbox', { name: /Phone or WhatsApp/ }), { target: { value: '+221 77 123 45 67' } });
  await chooseOption(/Country of residence/, country);
  type(/City/, 'Dakar');
};

beforeEach(() => {
  jest.clearAllMocks();
  resetRestrictedCountriesCache();
  apiClient.get.mockImplementation(url => Promise.resolve(
    url.includes('/api/settings/public')
      ? { data: { data: { compliance: { restrictedCountries: ['SY', 'IR'] } } } }
      : { data: { data: SERVICES } }
  ));
});

describe('JoinNetwork form', () => {
  it('blocks residents of an excluded country with a link to the policy', async () => {
    renderPage();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    await fillPersonal(countryName('SY', 'en'));

    expect(await screen.findByText(/cannot accept applications from residents of this country/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /compliance policy/i })).toHaveAttribute('href', '/where-we-work');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('keeps the bot check out of sight and out of browser autofill', async () => {
    renderPage();
    const field = await screen.findByTestId('bot-check');
    expect(field).not.toBeVisible();
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(field.getAttribute('name')).not.toMatch(/company|website|url/i);
  });

  it('shows the errors of a step before moving on', async () => {
    renderPage();
    next();
    expect(await screen.findAllByText('This field is required')).not.toHaveLength(0);
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 5/)).toBeInTheDocument();
  });

  it('walks through the five steps and sends the application with its CV', async () => {
    apiClient.post.mockResolvedValue({ data: { success: true, data: { applicationNumber: 'NA-2026-ABCDEF12' } } });
    renderPage();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));

    await fillPersonal();
    next();

    expect(await screen.findByText(/Step 2 of 5/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Both' }));
    type(/Professional title/, 'Quality consultant');
    fireEvent.change(screen.getByRole('spinbutton', { name: /Years of experience/ }), { target: { value: '12' } });
    type(/Highest qualification/, 'MSc Quality Management');
    type(/Field of specialization/, 'ISO 9001');
    await chooseOption(/Services you can deliver/, 'Quality and ISO systems');
    type(/Short professional summary/, 'Quality consultant with twelve years of experience implementing ISO 9001 in food factories.');
    await chooseSelect('Language', 'French');
    await chooseSelect('Level', 'Native');
    next();

    expect(await screen.findByText(/Step 3 of 5/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Countries where you can work/ })).toBeInTheDocument();
    await chooseOption(/Countries where you can work/, countryName('GH', 'en'));
    fireEvent.click(screen.getByRole('radio', { name: 'Remote' }));
    next();

    expect(await screen.findByText(/Step 4 of 5/)).toBeInTheDocument();
    const cv = new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('cv-input'), { target: { files: [cv] } });
    const names = screen.getAllByRole('textbox', { name: /^Name/ });
    const organizations = screen.getAllByRole('textbox', { name: /^Organization/ });
    const emails = screen.getAllByRole('textbox', { name: /^Email/ });
    [['Moussa Ba', 'Dakar Foods', 'moussa@example.com'], ['Claire Martin', 'QualiTech', 'claire@example.com']]
      .forEach(([name, organization, email], index) => {
        fireEvent.change(names[index], { target: { value: name } });
        fireEvent.change(organizations[index], { target: { value: organization } });
        fireEvent.change(emails[index], { target: { value: email } });
      });
    next();

    expect(await screen.findByText(/Step 5 of 5/)).toBeInTheDocument();
    screen.getAllByRole('checkbox').forEach(box => fireEvent.click(box));
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));

    expect(await screen.findByText('NA-2026-ABCDEF12')).toBeInTheDocument();
    const [url, body, options] = apiClient.post.mock.calls[0];
    expect(url).toMatch(/\/api\/network-applications$/);
    expect(options.timeout).toBe(120000);
    expect(body.get('cv').name).toBe('cv.pdf');
    const data = JSON.parse(body.get('data'));
    expect(data).toMatchObject({
      fullName: 'Amina Diallo',
      phone: '+221771234567',
      countryOfResidence: 'SN',
      applicationType: 'both',
      services: ['quality-iso'],
      yearsOfExperience: 12,
      languages: [{ language: 'fr', level: 'native' }],
      coverageCountries: ['GH'],
      deliveryMode: 'remote',
      preferredLanguage: 'en',
      companyWebsite: ''
    });
    expect(Object.values(data.declarations)).toEqual([true, true, true, true, true]);
  });

  it('does not offer excluded countries as coverage', async () => {
    const form = { coverageCountries: [], deliveryMode: '', availableDaysPerMonth: '', rateAmount: '' };
    expect(validateStep(2, form)).toEqual({ coverageCountries: 'join_errRequired', deliveryMode: 'join_errRequired' });
  });
});

describe('JoinNetwork checks', () => {
  const base = {
    email: 'amina@example.com',
    cv: new File(['x'], 'cv.pdf', { type: 'application/pdf' }),
    certificates: [],
    references: [
      { name: 'Moussa Ba', organization: 'Dakar Foods', email: 'moussa@example.com' },
      { name: 'Claire Martin', organization: 'QualiTech', email: 'claire@example.com' }
    ]
  };

  it('checks files and references', () => {
    expect(validateStep(3, base)).toEqual({});
    expect(validateStep(3, { ...base, cv: new File(['x'], 'cv.docx', { type: 'application/msword' }) }).cv).toBe('join_errFileType');
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    expect(validateStep(3, { ...base, cv: big }).cv).toBe('join_errFileSize');
    expect(validateStep(3, { ...base, references: [base.references[0], base.references[0]] }).references).toBe('join_errReferencesDistinct');
  });

  it('requires all declarations', () => {
    const declarations = Object.fromEntries(DECLARATIONS.map(key => [key, true]));
    expect(validateStep(4, { declarations })).toEqual({});
    expect(validateStep(4, { declarations: { ...declarations, privacy: false } })).toEqual({ declarations: 'join_errDeclarations' });
  });

  it('sends an empty rate when none is given', () => {
    const payload = buildPayload({
      fullName: ' A ', email: ' a@b.co ', phone: '+20 (100) 123-4567', countryOfResidence: 'EG', city: 'Cairo', linkedinUrl: '',
      applicationType: 'trainer', professionalTitle: 'T', highestQualification: 'Q', specialization: 'S', services: [], sectors: [],
      yearsOfExperience: '3', bio: 'b', languages: [], coverageCountries: [], deliveryMode: 'remote', availableDaysPerMonth: '',
      rateAmount: '', rateUnit: 'day', references: [], declarations: {}, companyWebsite: ''
    }, 'ar', 123);
    expect(payload).toMatchObject({ fullName: 'A', phone: '+201001234567', expectedRate: '', yearsOfExperience: 3, preferredLanguage: 'ar', formStartedAt: 123 });
  });

  it('maps server answers to messages and steps', () => {
    const answer = (status, data) => ({ response: { status, data } });
    expect(submitErrorOf(answer(403, { code: 'RESTRICTED_COUNTRY' }))).toEqual({ key: 'join_errCountry', step: 0 });
    expect(submitErrorOf(answer(409, { code: 'DUPLICATE_APPLICATION' }))).toEqual({ key: 'join_errDuplicate', step: 0 });
    expect(submitErrorOf(answer(429, {}))).toEqual({ key: 'join_errRateLimit' });
    expect(submitErrorOf(answer(400, { field: 'cv', message: 'cv must be 5 MB or smaller' }))).toEqual({ key: 'join_errFileSize', step: 3 });
    expect(submitErrorOf(answer(400, { field: 'references.1.email', message: 'invalid' }))).toEqual({ key: 'join_errServerField', step: 3 });
    expect(submitErrorOf(new Error('Network Error'))).toEqual({ key: 'join_errSubmit' });
  });
});
