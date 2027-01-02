import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import i18n from '../i18n';
import AdminConsultationRequests from '../pages/AdminConsultationRequests';
import AdminProjects from '../pages/AdminProjects';
import apiClient from '../services/apiClient';

jest.mock('../services/apiClient', () => ({ get: jest.fn(), put: jest.fn(), post: jest.fn() }));
jest.mock('../services/tokenStore', () => ({ getAccessToken: () => 'token' }));
jest.mock('../components/SanctionsScreeningCard', () => () => <div>screening card</div>);

const ARABIC = /[\u0600-\u06FF]/;
const answer = data => Promise.resolve({ data: { data } });

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('Consultation requests (admin)', () => {
  it('shows an English heading and says when there is no request', async () => {
    apiClient.get.mockReturnValue(answer([]));
    const { container } = render(<AdminConsultationRequests />);
    expect(screen.getByRole('heading', { name: 'Consultation requests' })).toBeInTheDocument();
    expect(await screen.findByText('No consultation requests yet.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('labels the status, client type and screening button', async () => {
    apiClient.get.mockReturnValue(answer([{
      _id: 'r1', title: 'Soil survey', requestNumber: 'CR-2027-1', challenge: 'Salinity', clientType: 'organization',
      status: 'more_information_required', client: { _id: 'u1', name: 'Sara Hassan' }, organizationName: 'Acme Agro'
    }]));
    const { container } = render(<AdminConsultationRequests />);
    expect(await screen.findByText('Soil survey')).toBeInTheDocument();
    expect(screen.getByText('More information required')).toBeInTheDocument();
    expect(screen.getByText('Organization')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sanctions screening' }));
    expect(screen.getByText('screening card')).toBeInTheDocument();
    expect(screen.queryByText('No consultation requests yet.')).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('clears the error once a status change succeeds after a failure', async () => {
    apiClient.get.mockReturnValue(answer([{ _id: 'r1', title: 'Soil survey', requestNumber: 'CR-2027-1', clientType: 'individual', status: 'submitted' }]));
    apiClient.put.mockRejectedValueOnce({ response: { data: { message: 'Status change refused' } } })
      .mockResolvedValueOnce({ data: { success: true } });
    render(<AdminConsultationRequests />);
    const status = await screen.findByRole('combobox', { name: 'Request status' });
    fireEvent.mouseDown(status);
    fireEvent.click(await screen.findByRole('option', { name: 'Under review' }));
    expect(await screen.findByText('Status change refused')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Request status' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Assigned' }));
    await waitFor(() => expect(screen.queryByText('Status change refused')).not.toBeInTheDocument());
    expect(apiClient.put).toHaveBeenLastCalledWith(expect.stringContaining('/requests/r1/status'), { status: 'assigned' }, expect.anything());
  });

  it('shows the Arabic heading and empty message in Arabic', async () => {
    await i18n.changeLanguage('ar');
    apiClient.get.mockReturnValue(answer([]));
    render(<AdminConsultationRequests />);
    expect(screen.getByRole('heading', { name: 'طلبات الاستشارة' })).toBeInTheDocument();
    expect(await screen.findByText('لا توجد طلبات استشارة بعد.')).toBeInTheDocument();
  });
});

describe('Consulting projects (admin)', () => {
  it('shows an English heading and says when there is no project', async () => {
    apiClient.get.mockReturnValue(answer([]));
    const { container } = render(<AdminProjects />);
    expect(screen.getByRole('heading', { name: 'Consulting projects' })).toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(await screen.findByText('No consulting projects yet.')).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('opens a project with its milestones and tasks in English', async () => {
    apiClient.get.mockImplementation(url => (url.endsWith('/projects')
      ? answer([{ _id: 'p1', title: 'Orchard audit', status: 'awaiting_advance_payment', progress: 40 }])
      : answer({ milestones: [], tasks: [{ _id: 't1', title: 'Visit the farm', status: 'in_progress' }] })));
    const { container } = render(<AdminProjects />);
    expect(await screen.findByText('Awaiting advance payment')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(await screen.findByText('No milestones yet.')).toBeInTheDocument();
    expect(screen.getByText('Visit the farm · In progress')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add milestone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add task' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(ARABIC);
  });

  it('shows the error when adding a task fails', async () => {
    apiClient.get.mockImplementation(url => (url.endsWith('/projects')
      ? answer([{ _id: 'p1', title: 'Orchard audit', status: 'planning' }])
      : answer({ milestones: [], tasks: [] })));
    apiClient.post.mockRejectedValue({ response: { data: { message: 'Task title is required' } } });
    render(<AdminProjects />);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    fireEvent.change(await screen.findByLabelText(/Task name/), { target: { value: 'Report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(screen.getByText('Task title is required')).toBeInTheDocument());

    // A successful retry removes the earlier error.
    apiClient.post.mockResolvedValue({ data: { success: true } });
    fireEvent.change(screen.getByLabelText(/Task name/), { target: { value: 'Report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(screen.queryByText('Task title is required')).not.toBeInTheDocument());
  });

  it('clears the error once a milestone is added after a failure', async () => {
    apiClient.get.mockImplementation(url => (url.endsWith('/projects')
      ? answer([{ _id: 'p1', title: 'Orchard audit', status: 'planning' }])
      : answer({ milestones: [], tasks: [] })));
    apiClient.post.mockRejectedValueOnce({ response: { data: { message: 'Milestone title is required' } } })
      .mockResolvedValueOnce({ data: { success: true } });
    render(<AdminProjects />);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    fireEvent.change(await screen.findByLabelText(/Milestone name/), { target: { value: 'Survey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }));
    expect(await screen.findByText('Milestone title is required')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Milestone name/), { target: { value: 'Survey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }));
    await waitFor(() => expect(screen.queryByText('Milestone title is required')).not.toBeInTheDocument());
  });
});
