import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Header from '../components/Header';

const mockAuth = jest.fn();
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => mockAuth() }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ language: 'en', changeLanguage: jest.fn() }) }));

describe('Header role navigation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    axios.get.mockImplementation(
      () => new Promise(() => {})
    );
  });
  it('links administrators to the administration dashboard', () => {
    mockAuth.mockReturnValue({ isAuthenticated: true, user: { role: 'super_admin' }, logout: jest.fn() });
    render(<MemoryRouter><Header /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /dashboard/i })).toHaveAttribute('href', '/admin/dashboard');
  });

  it('shows login for anonymous visitors', () => {
    mockAuth.mockReturnValue({ isAuthenticated: false, user: null, logout: jest.fn() });
    render(<MemoryRouter><Header /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /login/i })).toHaveAttribute('href', '/login');
  });

  it(
    'renders interactive header navigation using the API path',
    async () => {
      axios.get.mockResolvedValueOnce({
        data: {
          data: [
            {
              _id: 'interactive-1',
              slug: 'demo',
              title: {
                en: 'Interactive Demo'
              },
              pageType: 'interactive',
              path: '/interactive/demo'
            }
          ]
        }
      });

      mockAuth.mockReturnValue({
        isAuthenticated: false,
        user: null,
        logout: jest.fn()
      });

      render(
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByRole(
            'link',
            {
              name: 'Interactive Demo'
            }
          )
        ).toHaveAttribute(
          'href',
          '/interactive/demo'
        );
      });

      expect(
        axios.get
      ).toHaveBeenCalledWith(
        expect.stringContaining(
          '/api/pages'
        ),
        {
          params: {
            location: 'header'
          }
        }
      );
    }
  );
});
