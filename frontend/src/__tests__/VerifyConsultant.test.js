import '../i18n';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import VerifyTrainer, { consultantView, statusLabel } from '../pages/VerifyTrainer';
import apiClient from '../services/apiClient';

jest.mock('../services/apiClient', () => ({ __esModule: true, default: { get: jest.fn() } }));

const renderAt = path => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/verify/trainer/:trainerId" element={<VerifyTrainer />} />
      <Route path="/verify/consultant/:consultantId" element={<VerifyTrainer />} />
    </Routes>
  </MemoryRouter>
);

describe('consultant verification', () => {
  it('looks up a CO- id on the consultant endpoint and shows the accreditation', async () => {
    apiClient.get.mockResolvedValue({
      data: {
        success: true,
        verified: true,
        status: 'verified',
        data: {
          consultantId: 'CO-AB12CD34',
          fullName: 'Amina Diallo',
          professionalTitle: { en: 'Quality consultant' },
          expertise: ['ISO 9001'],
          accreditationNumber: 'GDC-2026-ABCDEF',
          accreditationIssueDate: '2026-12-31T00:00:00Z',
          accreditationExpiryDate: '2027-12-31T00:00:00Z'
        }
      }
    });

    renderAt('/verify/consultant/CO-AB12CD34');

    expect(await screen.findByText('Amina Diallo')).toBeInTheDocument();
    expect(apiClient.get.mock.calls[0][0]).toMatch(/\/api\/verify\/consultant\/CO-AB12CD34$/);
    expect(screen.getByText('Consultant ID')).toBeInTheDocument();
    expect(screen.getByText('GDC-2026-ABCDEF')).toBeInTheDocument();
    expect(screen.getByText('Quality consultant')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
  });

  it('still looks up trainer ids on the trainer endpoint', async () => {
    apiClient.get.mockResolvedValue({ data: { success: true, verified: true, status: 'approved', data: { trainerId: 'TR-1', fullName: 'Sam' } } });
    renderAt('/verify/trainer/TR-1');
    await waitFor(() => expect(apiClient.get).toHaveBeenCalled());
    expect(apiClient.get.mock.calls[0][0]).toMatch(/\/api\/verify\/trainer\/TR-1$/);
    expect(await screen.findByText('Trainer ID')).toBeInTheDocument();
  });

  it('maps the consultant record for the page', () => {
    expect(consultantView({ consultantId: 'CO-1', industries: ['food'], expertise: ['ISO'] }, 'suspended'))
      .toMatchObject({ kind: 'consultant', trainerId: 'CO-1', expertise: ['ISO', 'food'], verificationStatus: 'suspended' });
  });

  it('writes the status as a label', () => {
    expect(statusLabel('verified')).toBe('Verified');
    expect(statusLabel('under_review')).toBe('Under review');
    expect(statusLabel(undefined)).toBe('Unknown');
  });
});
