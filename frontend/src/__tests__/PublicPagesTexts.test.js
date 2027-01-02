import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import i18n from '../i18n';
import apiClient from '../services/apiClient';
import VerifyCertificate from '../pages/VerifyCertificate';
import NotFound from '../pages/NotFound';
import RouteTitle from '../components/RouteTitle';
import { applyTextOverrides } from '../services/textOverrides';

jest.mock('../services/apiClient', () => ({ __esModule: true, default: { get: jest.fn() } }));

const verifyAt = path => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/verify/certificate/:certificateId" element={<VerifyCertificate />} /></Routes>
  </MemoryRouter>
);

afterEach(async () => {
  applyTextOverrides('en', {});
  await i18n.changeLanguage('en');
});

describe('pages that had English written in the code', () => {
  it('show a certificate in Arabic, with its status in words', async () => {
    await i18n.changeLanguage('ar');
    apiClient.get.mockResolvedValue({ data: { success: true, verified: true, status: 'active', data: { certificateId: 'CERT-1', recipientName: 'Amina', credentialTitle: { en: 'HACCP', ar: 'هاسب' }, duration: 16, issueDate: '2026-09-09T00:00:00Z' } } });
    verifyAt('/verify/certificate/CERT-1');
    expect(await screen.findByText('Amina')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'التحقق من الشهادة' })).toBeInTheDocument();
    expect(screen.getAllByText('سارية').length).toBeGreaterThan(0);
    expect(screen.getByText('هاسب')).toBeInTheDocument();
    expect(screen.getByText('16 ساعة')).toBeInTheDocument();
  });

  it('say in the visitor\'s language that a certificate does not exist', async () => {
    await i18n.changeLanguage('fr');
    apiClient.get.mockRejectedValue({ response: { status: 404, data: { message: 'Credential not found' } } });
    verifyAt('/verify/certificate/CERT-NONE');
    expect(await screen.findByText('Aucun certificat ne porte cet identifiant.')).toBeInTheDocument();
  });

  it('show the 404 page in Arabic', async () => {
    await i18n.changeLanguage('ar');
    render(<MemoryRouter><NotFound /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'الصفحة غير موجودة' })).toBeInTheDocument();
  });

  it('use a replaced page title in the browser tab', async () => {
    applyTextOverrides('en', { seo_contact_title: 'Talk to us' });
    render(<MemoryRouter initialEntries={['/contact']}><RouteTitle /></MemoryRouter>);
    await waitFor(() => expect(document.title).toBe('Talk to us | GreenDye for Training and Consultancy'));
  });
});
