import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import SanctionsScreeningCard, { statusText } from '../components/SanctionsScreeningCard';
import { clientNames } from '../pages/AdminConsultationRequests';
import adminService from '../services/adminService';

jest.mock('../services/adminService', () => ({
  getScreenings: jest.fn(),
  createScreening: jest.fn(),
  downloadScreeningEvidence: jest.fn()
}));

const renderCard = () => render(
  <SanctionsScreeningCard subjectType="trainer" subjectId="t1" defaultNames={[{ name: 'Mohamed Ali', role: 'person' }]} />
);
const entries = formData => Object.fromEntries(formData.entries());

beforeEach(() => {
  jest.clearAllMocks();
  adminService.getScreenings.mockResolvedValue({ success: true, data: [], status: { code: 'SCREENING_REQUIRED', validDays: 30 } });
});

describe('statusText', () => {
  it('describes each state of the latest screening', () => {
    expect(statusText(null).label).toBe('Not screened');
    expect(statusText({ code: 'SCREENING_MATCH' }).color).toBe('error');
    expect(statusText({ code: 'SCREENING_EXPIRED', validDays: 30 }).label).toBe('Older than 30 days: screen again');
    expect(statusText({ code: 'SCREENING_CLEAR', validUntil: '2027-02-01T10:00:00Z' }).label).toBe('Clear until Feb 1, 2027');
  });
});

describe('SanctionsScreeningCard', () => {
  it('loads the screenings of the person and says none is recorded', async () => {
    renderCard();
    expect(await screen.findByText('Not screened')).toBeInTheDocument();
    expect(screen.getByText('No screening recorded yet.')).toBeInTheDocument();
    expect(adminService.getScreenings).toHaveBeenCalledWith('trainer', 't1');
    expect(screen.queryByRole('button', { name: 'Show older records' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Consolidated Screening List' })).toHaveAttribute('href', 'https://www.trade.gov/data-visualization/csl-search');
  });

  it('records a screening with the names, the result and the evidence file', async () => {
    adminService.createScreening.mockResolvedValue({ success: true });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Record a screening' }));

    expect(screen.getByLabelText('Name')).toHaveValue('Mohamed Ali');
    fireEvent.click(screen.getByLabelText('No match'));
    const file = new File(['%PDF-1.7'], 'result.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByTestId('screening-evidence'), { target: { files: [file] } });

    adminService.getScreenings.mockResolvedValue({
      success: true,
      data: [{ _id: 's1', result: 'no_match', names: [{ name: 'Mohamed Ali' }], screenedAt: '2027-01-02T10:00:00Z', screenedBy: { name: 'Admin' }, evidence: { originalName: 'result.pdf' } }],
      status: { code: 'SCREENING_CLEAR', validUntil: '2027-02-01T10:00:00Z', validDays: 30 }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save screening' }));

    await waitFor(() => expect(adminService.createScreening).toHaveBeenCalled());
    const sent = adminService.createScreening.mock.calls[0][0];
    expect(entries(sent)).toMatchObject({
      subjectType: 'trainer',
      subject: 't1',
      names: JSON.stringify([{ name: 'Mohamed Ali', role: 'person' }]),
      result: 'no_match'
    });
    expect(sent.get('evidence')).toBe(file);
    expect(await screen.findByText('Clear until Feb 1, 2027')).toBeInTheDocument();
    expect(screen.getByText('Screening recorded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'evidence' })).toBeInTheDocument();
  });

  it('asks why a possible match was cleared before saving', async () => {
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Record a screening' }));
    fireEvent.click(screen.getByLabelText('Possible match cleared'));
    fireEvent.click(screen.getByRole('button', { name: 'Save screening' }));
    expect(await screen.findByText('Explain why the possible match is not this person.')).toBeInTheDocument();
    expect(adminService.createScreening).not.toHaveBeenCalled();
  });

  it('warns what to do after a confirmed match', async () => {
    adminService.getScreenings.mockResolvedValue({
      success: true,
      data: [{ _id: 's1', result: 'match', names: [{ name: 'Mohamed Ali' }], screenedAt: '2027-01-02T10:00:00Z' }],
      status: { code: 'SCREENING_MATCH', validDays: 30 }
    });
    renderCard();
    expect(await screen.findByText(/report it to OFAC within 10 business days/)).toBeInTheDocument();
  });
});

describe('SanctionsScreeningCard after saving', () => {
  it('shows a confirmed match even if the refresh fails', async () => {
    adminService.createScreening.mockResolvedValue({
      success: true,
      data: { _id: 's9', result: 'match', names: [{ name: 'Mohamed Ali' }], screenedAt: '2027-01-02T10:00:00Z' },
      status: { code: 'SCREENING_MATCH', validDays: 30 }
    });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Record a screening' }));
    fireEvent.click(screen.getByLabelText('Confirmed match'));
    adminService.getScreenings.mockRejectedValue(new Error('Network Error'));
    fireEvent.click(screen.getByRole('button', { name: 'Save screening' }));

    expect(await screen.findByText(/report it to OFAC within 10 business days/)).toBeInTheDocument();
    expect(screen.getByText('Confirmed match: do not go ahead')).toBeInTheDocument();
  });

  it('loads older records a page at a time', async () => {
    const item = (id, day) => ({ _id: id, result: 'no_match', names: [{ name: 'Mohamed Ali' }], screenedAt: `2026-12-${day}T10:00:00Z` });
    adminService.getScreenings
      .mockResolvedValueOnce({ success: true, data: [item('a', 20)], status: { code: 'SCREENING_EXPIRED', validDays: 30 }, pagination: { page: 1, limit: 1, total: 2, pages: 2 } })
      .mockResolvedValueOnce({ success: true, data: [item('b', 10)], pagination: { page: 2, limit: 1, total: 2, pages: 2 } });
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: 'Show older records' }));
    await waitFor(() => expect(adminService.getScreenings).toHaveBeenLastCalledWith('trainer', 't1', 2));
    expect(await screen.findByText(/Dec 10, 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show older records' })).not.toBeInTheDocument();
  });
});

describe('clientNames', () => {
  it('searches the client and the organization', () => {
    expect(clientNames({ client: { name: 'Sara Hassan' }, organizationName: 'Acme Agro' })).toEqual([
      { name: 'Sara Hassan', role: 'person' },
      { name: 'Acme Agro', role: 'entity' }
    ]);
    expect(clientNames({ client: { name: 'Sara Hassan' } })).toEqual([{ name: 'Sara Hassan', role: 'person' }]);
  });
});
