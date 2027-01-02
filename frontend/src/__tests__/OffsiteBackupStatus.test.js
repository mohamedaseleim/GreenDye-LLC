import React from 'react';
import { render, screen } from '@testing-library/react';

import i18n from '../i18n';
import OffsiteBackupStatus from '../components/OffsiteBackupStatus';

afterEach(async () => { await i18n.changeLanguage('en'); });

describe('copy on Google Drive', () => {
  it('says when there is no copy yet', () => {
    render(<OffsiteBackupStatus status={null} />);
    expect(screen.getByText(/No copy has been made to Google Drive yet/)).toBeInTheDocument();
  });

  it('shows the last copy, and warns when it is old', () => {
    const status = { ok: true, finishedAt: '2027-01-02T03:00:10Z', databaseCopies: 12, keepDays: 90, stale: false };
    const { rerender } = render(<OffsiteBackupStatus status={status} />);
    expect(screen.getByText(/12 database backups and the uploaded files/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveClass('MuiAlert-standardSuccess');
    rerender(<OffsiteBackupStatus status={{ ...status, stale: true }} />);
    expect(screen.getByText(/more than two days old/)).toBeInTheDocument();
  });

  it('shows why the last copy failed, in Arabic too', async () => {
    await i18n.changeLanguage('ar');
    render(<OffsiteBackupStatus status={{ ok: false, finishedAt: '2027-01-02T03:00:10Z', message: 'rclone is not installed' }} />);
    expect(screen.getByText(/فشلت آخر نسخة/)).toBeInTheDocument();
    expect(screen.getByText(/rclone is not installed/)).toBeInTheDocument();
  });
});
