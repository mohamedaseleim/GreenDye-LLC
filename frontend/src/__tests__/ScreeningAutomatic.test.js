import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ScreeningRuns from '../components/ScreeningRuns';
import ScreeningAlertsBanner from '../components/ScreeningAlertsBanner';
import SanctionsScreeningCard from '../components/SanctionsScreeningCard';
import adminService from '../services/adminService';

jest.mock('../services/adminService', () => ({
  getScreeningRuns: jest.fn(),
  startScreeningRun: jest.fn(),
  getScreeningsPendingReview: jest.fn(),
  getScreenings: jest.fn(),
  createScreening: jest.fn()
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));

beforeEach(() => jest.clearAllMocks());

describe('ScreeningRuns', () => {
  it('shows the latest runs and starts a check on request', async () => {
    adminService.getScreeningRuns.mockResolvedValue({
      data: [{ _id: 'r1', startedAt: '2027-01-03T03:00:00Z', trigger: 'schedule', status: 'ok', listEntries: 26391, peopleChecked: 3, possibleMatches: 2, newRecords: 1 }]
    });
    adminService.startScreeningRun.mockResolvedValue({ message: 'The check has started. It usually takes a minute or two.' });
    render(<ScreeningRuns />);

    expect(await screen.findByText('26391')).toBeInTheDocument();
    expect(screen.getByText('Daily')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Run the check now' }));
    expect(await screen.findByText('The check has started. It usually takes a minute or two.')).toBeInTheDocument();
    expect(adminService.getScreeningRuns).toHaveBeenCalledTimes(2);
  });

  it('shows why a run failed and why a new one cannot start yet', async () => {
    adminService.getScreeningRuns.mockResolvedValue({
      data: [{ _id: 'r1', startedAt: '2027-01-03T03:00:00Z', trigger: 'manual', startedBy: { name: 'Admin' }, status: 'failed', error: 'Downloading the screening list took too long' }]
    });
    adminService.startScreeningRun.mockRejectedValue({ response: { data: { message: 'A check was started less than 10 minutes ago. Wait for it to finish.' } } });
    render(<ScreeningRuns />);

    expect(await screen.findByText('Failed — Downloading the screening list took too long')).toBeInTheDocument();
    expect(screen.getByText('Manual (Admin)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Run the check now' }));
    expect(await screen.findByText(/less than 10 minutes ago/)).toBeInTheDocument();
  });
});

describe('ScreeningAlertsBanner', () => {
  it('lists the people to review with a link to their page', async () => {
    adminService.getScreeningsPendingReview.mockResolvedValue({
      data: [{ subjectType: 'trainer', subject: 't1', name: 'Mohamed Ali', matches: 2 }]
    });
    render(<MemoryRouter><ScreeningAlertsBanner /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Mohamed Ali' })).toHaveAttribute('href', '/admin/trainers');
    expect(screen.getByText('screeningReviewDue')).toBeInTheDocument();
  });

  it('shows nothing when there is nothing to review', async () => {
    adminService.getScreeningsPendingReview.mockResolvedValue({ data: [] });
    const { container } = render(<MemoryRouter><ScreeningAlertsBanner /></MemoryRouter>);
    await waitFor(() => expect(adminService.getScreeningsPendingReview).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SanctionsScreeningCard with a possible match from the daily check', () => {
  it('shows the listed parties and offers only the results an administrator records', async () => {
    adminService.getScreenings.mockResolvedValue({
      data: [{
        _id: 's1',
        method: 'automatic',
        result: 'possible_match',
        names: [{ name: 'Mohamed Ali' }],
        screenedAt: '2027-01-03T03:00:00Z',
        matches: [{ entryId: 'sdn-1', listedName: 'ALI, Muhammad', type: 'Individual', source: 'SDN', programs: ['SDGT'], searchedName: 'Mohamed Ali' }]
      }],
      status: { code: 'SCREENING_REVIEW', validDays: 30 }
    });
    render(<SanctionsScreeningCard subjectType="trainer" subjectId="t1" defaultNames={[{ name: 'Mohamed Ali' }]} />);

    expect(await screen.findByText('Possible match: review it')).toBeInTheDocument();
    expect(screen.getByText(/Approval and the company's signature are blocked until then/)).toBeInTheDocument();
    expect(screen.getByText('ALI, Muhammad · Individual · SDN · SDGT (compared with "Mohamed Ali")')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Record a screening' }));
    // A possible match needs a reasoned answer: cleared or confirmed, not "no match".
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByLabelText('No match')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Possible match found by the daily check')).not.toBeInTheDocument();
  });
});
