import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ComplianceRecords, { changeText } from '../components/ComplianceRecords';
import ComplianceReviewBanner from '../components/ComplianceReviewBanner';
import adminService from '../services/adminService';

jest.mock('../services/adminService', () => ({
  getComplianceReviews: jest.fn(),
  getComplianceRefusals: jest.fn(),
  downloadComplianceRefusalsCsv: jest.fn(),
  getComplianceStatus: jest.fn()
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key, values) => `${key} ${JSON.stringify(values || {})}` })
}));

beforeEach(() => jest.clearAllMocks());

describe('changeText', () => {
  it('shows what a save added and removed', () => {
    expect(changeText({ added: ['CU'], removed: ['IL'] })).toBe('+CU −IL');
    expect(changeText({ added: [], removed: [] })).toBe('no change');
  });
});

describe('ComplianceRecords', () => {
  it('lists the reviews and the refusals by month, country and form', async () => {
    adminService.getComplianceReviews.mockResolvedValue({
      data: [{ _id: 'r1', reviewedAt: '2027-01-02T00:30:00Z', reviewedBy: { name: 'Admin' }, countries: Array(24).fill('XX'), added: [], removed: ['IL'], note: 'Legal review' }]
    });
    adminService.getComplianceRefusals.mockResolvedValue({
      data: [{ month: '2027-01', country: 'SY', form: 'public_inquiry', count: 3 }],
      total: 3
    });
    render(<ComplianceRecords />);

    expect(await screen.findByText(/24 countries · −IL — Legal review/)).toBeInTheDocument();
    expect(screen.getByText('Syria (SY)')).toBeInTheDocument();
    expect(screen.getByText('Quick inquiry')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(adminService.getComplianceRefusals).toHaveBeenCalledWith(12);
  });

  it('downloads every month as CSV', async () => {
    adminService.getComplianceReviews.mockResolvedValue({ data: [] });
    adminService.getComplianceRefusals.mockResolvedValue({ data: [], total: 0 });
    adminService.downloadComplianceRefusalsCsv.mockResolvedValue(new Blob(['month,country,form,count\n']));
    global.URL.createObjectURL = jest.fn(() => 'blob:csv');
    global.URL.revokeObjectURL = jest.fn();
    render(<ComplianceRecords />);

    expect(await screen.findByText('No request was refused in this period.')).toBeInTheDocument();
    expect(screen.getByText('No review recorded yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Download all months (CSV)' }));
    await waitFor(() => expect(adminService.downloadComplianceRefusalsCsv).toHaveBeenCalled());
  });
});

describe('ComplianceRecords history', () => {
  it('loads older reviews a page at a time', async () => {
    const review = (id, note) => ({ _id: id, reviewedAt: '2027-01-02T00:30:00Z', countries: ['IR'], added: [], removed: [], note });
    adminService.getComplianceReviews
      .mockResolvedValueOnce({ data: [review('r11', 'Newest')], pagination: { page: 1, limit: 1, total: 2, pages: 2 } })
      .mockResolvedValueOnce({ data: [review('r1', 'Oldest')], pagination: { page: 2, limit: 1, total: 2, pages: 2 } });
    adminService.getComplianceRefusals.mockResolvedValue({ data: [], total: 0 });
    render(<ComplianceRecords />);

    fireEvent.click(await screen.findByRole('button', { name: 'Show older reviews' }));
    expect(await screen.findByText(/Oldest/)).toBeInTheDocument();
    expect(adminService.getComplianceReviews).toHaveBeenLastCalledWith(2);
    expect(screen.queryByRole('button', { name: 'Show older reviews' })).not.toBeInTheDocument();
  });
});

describe('ComplianceReviewBanner', () => {
  const renderBanner = () => render(<MemoryRouter><ComplianceReviewBanner /></MemoryRouter>);

  it('warns when the review is due and links to the Compliance tab', async () => {
    adminService.getComplianceStatus.mockResolvedValue({ data: { stale: true, daysSinceReview: 120, reviewEveryDays: 90 } });
    renderBanner();
    expect(await screen.findByText('complianceReviewDue {"days":120,"every":90}')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/admin/settings?tab=compliance');
  });

  it('says when no review was ever recorded', async () => {
    adminService.getComplianceStatus.mockResolvedValue({ data: { stale: true, daysSinceReview: null, reviewEveryDays: 90 } });
    renderBanner();
    expect(await screen.findByText('complianceReviewNever {"every":90}')).toBeInTheDocument();
  });

  it('shows nothing when the review is recent', async () => {
    adminService.getComplianceStatus.mockResolvedValue({ data: { stale: false, daysSinceReview: 3, reviewEveryDays: 90 } });
    const { container } = renderBanner();
    await waitFor(() => expect(adminService.getComplianceStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
