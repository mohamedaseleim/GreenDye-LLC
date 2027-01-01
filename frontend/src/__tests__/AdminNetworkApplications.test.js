import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import AdminNetworkApplications, { ACCREDIT_NEXT, NEXT_STATUSES } from '../pages/AdminNetworkApplications';
import adminService from '../services/adminService';

jest.mock('../services/adminService', () => ({
  getNetworkApplications: jest.fn(),
  getNetworkApplication: jest.fn(),
  updateNetworkApplicationStatus: jest.fn(),
  addNetworkApplicationNote: jest.fn(),
  downloadNetworkApplicationFile: jest.fn(),
  convertNetworkApplication: jest.fn(),
  deleteNetworkApplication: jest.fn()
}));

const row = {
  _id: 'a1',
  applicationNumber: 'NA-2026-ABCDEF12',
  fullName: 'Amina Diallo',
  email: 'amina@example.com',
  countryOfResidence: 'SN',
  applicationType: 'both',
  professionalTitle: 'Quality consultant',
  yearsOfExperience: 12,
  status: 'accepted',
  createdAt: '2026-12-30T10:00:00Z'
};

const detail = {
  ...row,
  phone: '+221771234567',
  city: 'Dakar',
  preferredLanguage: 'fr',
  highestQualification: 'MSc',
  specialization: 'ISO 9001',
  services: ['quality-iso'],
  sectors: ['food'],
  bio: 'Summary',
  languages: [{ language: 'fr', level: 'native' }],
  coverageCountries: ['SN', 'GH'],
  deliveryMode: 'remote',
  cv: { _id: 'f1', originalName: 'cv.pdf', size: 2048 },
  certificates: [],
  references: [{ name: 'Moussa Ba', organization: 'Dakar Foods', email: 'moussa@example.com' }],
  declarations: { accurate: true, verificationConsent: true, sanctionsDeclaration: true, codeOfConduct: true, privacy: true },
  declarationsVersion: '2026-12-30',
  statusHistory: [{ from: null, to: 'new', at: '2026-12-30T10:00:00Z' }],
  notes: [],
  converted: {}
};

beforeEach(() => {
  jest.clearAllMocks();
  adminService.getNetworkApplications.mockResolvedValue({ data: [row], total: 1, pages: 1 });
  adminService.getNetworkApplication.mockResolvedValue({ data: detail });
});

describe('AdminNetworkApplications', () => {
  it('lists applications and filters by status', async () => {
    render(<AdminNetworkApplications />);
    expect(await screen.findByText('Amina Diallo')).toBeInTheDocument();
    expect(screen.getByText('Senegal')).toBeInTheDocument();
    expect(adminService.getNetworkApplications).toHaveBeenCalledWith({ page: 1, limit: 20 });

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Status' }));
    fireEvent.click(within(await screen.findByRole('listbox')).getByRole('option', { name: 'Interview' }));
    await waitFor(() => expect(adminService.getNetworkApplications).toHaveBeenLastCalledWith({ page: 1, limit: 20, status: 'interview' }));
  });

  it('creates the profile of an accepted application', async () => {
    adminService.convertNetworkApplication.mockResolvedValue({
      success: true,
      newAccount: true,
      emailSent: true,
      data: { ...detail, converted: { at: '2026-12-31T09:00:00Z' } }
    });
    render(<AdminNetworkApplications />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));

    expect(await screen.findByText('Personal details')).toBeInTheDocument();
    expect(screen.getByText(/cv\.pdf \(2 KB\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create network profile' }));

    expect(await screen.findByText(/72-hour password link was emailed/)).toBeInTheDocument();
    // The application is for both roles, so both accreditation pages are named.
    expect(screen.getByText(/After the pilot assignment: continue the accreditation from the Trainers page \(trainer profile\) and the Consultants page/)).toBeInTheDocument();
    expect(adminService.convertNetworkApplication).toHaveBeenCalledWith('a1');
    expect(screen.getByText(/Profile created on/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create network profile' })).not.toBeInTheDocument();
  });

  it('offers only the next review steps', () => {
    expect(NEXT_STATUSES.new).toEqual(['under_review', 'rejected']);
    expect(NEXT_STATUSES.accepted).toEqual(['rejected']);
  });
});

describe('after the profile is created', () => {
  it('points to the page where each profile is accredited', () => {
    expect(ACCREDIT_NEXT.trainer).toMatch(/Trainers page/);
    expect(ACCREDIT_NEXT.consultant).toMatch(/Consultants page/);
    expect(ACCREDIT_NEXT.both).toMatch(/Trainers page.*Consultants page/);
  });
});
