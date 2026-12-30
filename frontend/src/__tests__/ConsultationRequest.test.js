import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import '../i18n';
import ConsultationRequest from '../pages/ConsultationRequest';
import apiClient from '../services/apiClient';
import { resetRestrictedCountriesCache } from '../hooks/useRestrictedCountries';
import { countryName, countryOptions } from '../utils/countries';

jest.mock('../services/apiClient', () => ({
  get: jest.fn(),
  post: jest.fn()
}));

jest.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, loading: false })
}));

jest.mock('../contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en' })
}));

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/request-consultation']}>
      <ConsultationRequest />
    </MemoryRouter>
  );

const chooseCountry = async name => {
  const input = screen.getByRole('combobox', { name: /Country/ });
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(await screen.findByRole('option', { name }));
};

const fillRequiredText = () => {
  fireEvent.change(screen.getByRole('textbox', { name: /Request title/i }), {
    target: { value: 'Quality system' }
  });
  fireEvent.change(screen.getByRole('textbox', { name: /challenge/i }), {
    target: { value: 'We need an ISO 9001 system.' }
  });
};

describe('ConsultationRequest country field', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRestrictedCountriesCache();
    apiClient.get.mockImplementation(url =>
      Promise.resolve(
        url.includes('/api/settings/public')
          ? { data: { data: { compliance: { restrictedCountries: ['SY'] } } } }
          : { data: { data: [] } }
      )
    );
  });

  it('warns and blocks sending when an excluded country is chosen', async () => {
    renderPage();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    await chooseCountry('Syria');

    expect(await screen.findByText(/unable to accept requests from this country/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read our compliance policy' })).toHaveAttribute('href', '/where-we-work');
    expect(screen.getByRole('button', { name: /send request/i })).toBeDisabled();
  });

  it('asks for a country before sending', async () => {
    renderPage();
    fillRequiredText();
    const input = screen.getByRole('combobox', { name: /Country/ });
    expect(input).toBeRequired();

    // Typed text that matches no country still counts as no country.
    fireEvent.change(input, { target: { value: 'Atlantis' } });
    fireEvent.submit(input.closest('form'));

    expect(await screen.findByText('Choose your country.')).toBeInTheDocument();
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it('sends the country as a code', async () => {
    apiClient.post.mockResolvedValue({ data: { data: { requestNumber: 'CR-2026-1' } } });
    renderPage();
    await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
    fillRequiredText();
    await chooseCountry('Egypt');
    fireEvent.click(screen.getByRole('button', { name: /send request/i }));

    await waitFor(() => expect(apiClient.post).toHaveBeenCalledTimes(1));
    expect(apiClient.post.mock.calls[0][1].country).toBe('EG');
  });
});

describe('country names', () => {
  it('names countries in the page language and sorts them', () => {
    expect(countryName('EG', 'ar')).toBe('مصر');
    expect(countryName('EG', 'fr')).toBe('Égypte');
    const names = countryOptions('en').map(option => option.name);
    expect(names).toEqual([...names].sort(new Intl.Collator('en').compare));
  });
});
