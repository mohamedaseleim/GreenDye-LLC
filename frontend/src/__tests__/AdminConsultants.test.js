import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import AdminConsultants, { ACTIONS, actionsFor } from '../pages/AdminConsultants';
import adminService from '../services/adminService';

jest.mock('../services/adminService', () => ({
  getConsultants: jest.fn(),
  getConsultant: jest.fn(),
  approveConsultant: jest.fn(),
  rejectConsultant: jest.fn(),
  suspendConsultant: jest.fn(),
  getScreenings: jest.fn(async () => ({ success: true, data: [], status: { code: 'SCREENING_REQUIRED', validDays: 30 } }))
}));

const row = {
  _id: 'c1',
  consultantId: 'CO-AB12CD34',
  fullName: 'Amina Diallo',
  user: { name: 'Amina Diallo', email: 'amina@example.com' },
  expertise: ['ISO 9001'],
  countries: ['SN'],
  verificationStatus: 'under_review'
};
const detail = {
  ...row,
  user: { name: 'Amina Diallo', email: 'amina@example.com', role: 'trainer', roles: ['trainer'] },
  professionalTitle: { en: 'Quality consultant' },
  bio: { en: 'Summary' },
  industries: ['food'],
  languages: [{ language: 'fr', proficiency: 'native' }],
  yearsOfExperience: 12,
  deliveryModes: ['remote', 'onsite'],
  isPublic: false,
  statusHistory: []
};

const open = async () => {
  render(<AdminConsultants />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
  return screen.findByRole('dialog');
};

beforeEach(() => {
  adminService.getConsultants.mockResolvedValue({ success: true, data: [row], pagination: { pages: 1 } });
  adminService.getConsultant.mockResolvedValue({ success: true, data: detail });
});

describe('AdminConsultants', () => {
  it('lists consultants with their status', async () => {
    render(<AdminConsultants />);
    expect(await screen.findByText('CO-AB12CD34')).toBeInTheDocument();
    expect(screen.getByText('amina@example.com')).toBeInTheDocument();
    expect(screen.getByText('Under review')).toBeInTheDocument();
    expect(adminService.getConsultants).toHaveBeenCalledWith({ page: 1, limit: 20 });
  });

  it('approves without a note and reloads the profile', async () => {
    adminService.approveConsultant.mockResolvedValue({ success: true });
    const dialog = await open();
    expect(await within(dialog).findByText('Quality consultant')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve and accredit' }));

    await waitFor(() => expect(adminService.approveConsultant).toHaveBeenCalledWith('c1', ''));
    await waitFor(() => expect(adminService.getConsultant).toHaveBeenCalledTimes(2));
  });

  it('asks for a reason before rejecting', async () => {
    adminService.rejectConsultant.mockResolvedValue({ success: true });
    const dialog = await open();
    await within(dialog).findByText('Quality consultant');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByText('Write the reason in the note first.')).toBeInTheDocument();
    expect(adminService.rejectConsultant).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Note (internal)'), { target: { value: 'References did not confirm' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(adminService.rejectConsultant).toHaveBeenCalledWith('c1', 'References did not confirm'));
  });

  it('offers only the actions the server allows', () => {
    expect(actionsFor('under_review')).toEqual(['approve', 'reject']);
    expect(actionsFor('verified')).toEqual(['suspend']);
    expect(actionsFor('revoked')).toEqual([]);
    expect(ACTIONS.approve).toContain('suspended');
  });
});
