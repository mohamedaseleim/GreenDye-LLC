import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import i18n from '../i18n';
import AdminProposals, { CURRENCIES } from '../pages/AdminProposals';
import AdminPayments from '../pages/AdminPayments';
import apiClient from '../services/apiClient';
import adminService from '../services/adminService';

jest.mock('../services/apiClient', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../services/tokenStore', () => ({ getAccessToken: () => 'token' }));
jest.mock('../services/adminService', () => ({ getAllTransactions: jest.fn(), getPaymentStats: jest.fn() }));
jest.mock('../components/ComplianceReviewBanner', () => () => null);
jest.mock('../components/ComplianceRecords', () => () => null);
jest.mock('../components/ScreeningRuns', () => () => null);
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const ARABIC = /[\u0600-\u06FF]/;
const answer = data => Promise.resolve({ data: { data } });
const request = { _id: 'r1', requestNumber: 'CR-2027-1', title: 'Soil survey' };

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('Proposals (admin)', () => {
  const lists = (proposals, requests) => apiClient.get.mockImplementation(url => answer(url.endsWith('/proposals') ? proposals : requests));

  it('is in English, and says when there is nothing yet', async () => {
    lists([], []);
    const { container } = render(<AdminProposals />);
    expect(screen.getByRole('heading', { name: 'Technical and financial proposals' })).toBeInTheDocument();
    expect(await screen.findByText('No proposals yet.')).toBeInTheDocument();
    expect(screen.getByText(/there is no request to answer yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save proposal' })).toBeDisabled();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('offers the six currencies of the site', async () => {
    lists([], [request]);
    render(<AdminProposals />);
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Currency' }));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option').map(option => option.textContent);
    expect(options).toEqual(CURRENCIES);
    expect(CURRENCIES).toEqual(['USD', 'EUR', 'EGP', 'SAR', 'AED', 'GBP']);
  });

  it('shows why a proposal could not be saved, and labels the statuses', async () => {
    lists([{ _id: 'p1', title: 'Survey plan', status: 'internal_review', pricing: { total: 500, currency: 'USD' } }], [request]);
    apiClient.post.mockRejectedValue({ response: { data: { message: 'Subtotal must be positive' } } });
    render(<AdminProposals />);
    expect(await screen.findByText('Internal review')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /Consultation request/ }));
    fireEvent.click(await screen.findByRole('option', { name: /CR-2027-1/ }));
    fireEvent.change(screen.getByLabelText(/Proposal title/), { target: { value: 'Plan' } });
    fireEvent.change(screen.getByLabelText(/Amount before tax/), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save proposal' }));
    expect(await screen.findByText('Subtotal must be positive')).toBeInTheDocument();
    expect(apiClient.post.mock.calls[0][1].pricing).toEqual({ subtotal: 10, taxRate: 0, discount: 0, currency: 'USD' });
  });
});

describe('Payments (admin)', () => {
  it('is in English and says when there are no payments', async () => {
    adminService.getAllTransactions.mockResolvedValue({ data: [] });
    adminService.getPaymentStats.mockResolvedValue({ data: { payments: [], invoices: [] } });
    const { container } = render(<AdminPayments />);
    expect(screen.getByRole('heading', { name: 'Consulting payments' })).toBeInTheDocument();
    expect(await screen.findByText('No payments or invoices yet.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('shows the totals per currency and labels each payment', async () => {
    adminService.getAllTransactions.mockResolvedValue({ data: [{ _id: 'x1', paymentNumber: 'PAY-1', status: 'completed', amount: 250, currency: 'USD', gateway: 'bank_transfer', client: { name: 'Sara' } }] });
    adminService.getPaymentStats.mockResolvedValue({ data: { invoices: [{ _id: 'USD', invoiced: 1000, paid: 250, overdue: 1 }] } });
    render(<AdminPayments />);
    expect(await screen.findByText('250 USD paid')).toBeInTheDocument();
    expect(screen.getByText('750 USD due · 1 overdue')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Bank transfer')).toBeInTheDocument();
  });

  it('is in Arabic when Arabic is chosen', async () => {
    await i18n.changeLanguage('ar');
    adminService.getAllTransactions.mockResolvedValue({ data: [] });
    adminService.getPaymentStats.mockResolvedValue({ data: { invoices: [] } });
    render(<AdminPayments />);
    expect(screen.getByRole('heading', { name: 'المدفوعات الاستشارية' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('لا توجد مدفوعات أو فواتير بعد.')).toBeInTheDocument());
  });
});

describe('Settings (admin)', () => {
  const AdminSettings = require('../pages/AdminSettings').default;
  const { SHOW_INACTIVE_SETTINGS } = require('../pages/AdminSettings');

  beforeEach(() => {
    Object.assign(adminService, {
      getSettings: jest.fn(async () => ({ data: { general: { siteName: 'GreenDye', socialMedia: {} }, compliance: { restrictedCountries: [] } } })),
      getApiKeys: jest.fn(async () => ({ data: [] }))
    });
  });

  it('shows only the tabs that change something', async () => {
    expect(SHOW_INACTIVE_SETTINGS).toBe(false);
    render(<AdminSettings />);
    const tabs = (await screen.findAllByRole('tab')).map(tab => tab.textContent);
    expect(tabs).toEqual(['General', 'Compliance']);
  });
});
