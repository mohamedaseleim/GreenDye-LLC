import '../i18n';
import React from 'react';

import {
  render,
  screen,
  waitFor
} from '@testing-library/react';

import {
  MemoryRouter,
  Route,
  Routes
} from 'react-router-dom';

import InteractivePage, {
  validatePublicRuntime
} from '../pages/InteractivePage';

import apiClient from
  '../services/apiClient';

let mockCurrentLanguage = 'en';

jest.mock(
  '../services/apiClient',
  () => ({
    get: jest.fn()
  })
);

jest.mock(
  '../services/errorReporter',
  () => ({
    reportError: jest.fn()
  })
);

jest.mock(
  '../contexts/LanguageContext',
  () => ({
    useLanguage: () => ({
      language: mockCurrentLanguage
    })
  })
);

jest.mock(
  '../components/InteractivePreview',
  () => {
    return function MockInteractivePreview({
      document,
      sandbox,
      title,
      showRuntimeMessages,
      showSecurityDetails
    }) {
      return (
        <section aria-label={title}>
          <span>
            Sandbox: {sandbox}
          </span>

          <span>
            Document: {document}
          </span>

          <span>
            Runtime messages visible: {
              String(showRuntimeMessages)
            }
          </span>

          <span>
            Security details visible: {
              String(showSecurityDetails)
            }
          </span>
        </section>
      );
    };
  }
);

const runtime = {
  slug: 'test',
  title: 'Interactive Test',
  description: 'Public interactive page',
  language: 'en',
  document:
    '<!doctype html><main>Runtime</main>',
  sandbox: 'allow-scripts',
  contentSecurityPolicy:
    "default-src 'none'; connect-src 'none'",
  policy: {
    network: false,
    sameOrigin: false,
    scripts: true,
    forms: false,
    downloads: false
  },
  version: 3,
  publishedAt:
    '2026-09-24T20:51:07.406Z',
  updatedAt:
    '2026-09-24T20:51:07.406Z'
};

const renderPage = () => render(
  <MemoryRouter
    initialEntries={[
      '/interactive/test'
    ]}
  >
    <Routes>
      <Route
        path="/interactive/:slug"
        element={<InteractivePage />}
      />
    </Routes>
  </MemoryRouter>
);

describe(
  'InteractivePage',
  () => {
    beforeEach(() => {
      jest.clearAllMocks();

      mockCurrentLanguage = 'en';

      apiClient.get.mockResolvedValue({
        data: {
          success: true,
          data: runtime
        }
      });
    });

    it(
      'loads the public runtime for the current language',
      async () => {
        renderPage();

        expect(
          await screen.findByRole(
            'heading',
            {
              name: 'Interactive Test'
            }
          )
        ).toBeInTheDocument();

        expect(
          apiClient.get
        ).toHaveBeenCalledWith(
          '/interactive-pages/test',
          {
            params: {
              language: 'en'
            }
          }
        );
      }
    );

    it(
      'passes server document and sandbox to the preview',
      async () => {
        renderPage();

        expect(
          await screen.findByText(
            'Sandbox: allow-scripts'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            'Document: '
            + '<!doctype html>'
            + '<main>Runtime</main>'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'verifies public technical details are hidden',
      async () => {
        renderPage();

        expect(
          await screen.findByText(
            'Runtime messages visible: false'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            'Security details visible: false'
          )
        ).toBeInTheDocument();

        expect(
          screen.queryByText('Version 3')
        ).not.toBeInTheDocument();
      }
    );

    it(
      'does not render raw document into the main DOM',
      async () => {
        const result =
          renderPage();

        await screen.findByText(
          'Sandbox: allow-scripts'
        );

        expect(
          result.container.querySelector(
            'main'
          )
        ).toBeNull();
      }
    );

    it(
      'shows a not-found state for a 404 response',
      async () => {
        apiClient.get.mockRejectedValue({
          response: {
            status: 404,
            data: {
              message:
                'Interactive page not found'
            }
          }
        });

        renderPage();

        expect(
          await screen.findByText(
            'Interactive page not found'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByRole(
            'link',
            {
              name: 'Go to Home'
            }
          )
        ).toHaveAttribute(
          'href',
          '/'
        );
      }
    );

    it(
      'rejects unsafe same-origin runtime',
      async () => {
        apiClient.get.mockResolvedValue({
          data: {
            success: true,
            data: {
              ...runtime,
              sandbox:
                'allow-scripts '
                + 'allow-same-origin'
            }
          }
        });

        renderPage();

        expect(
          await screen.findByText(
            'Unable to load interactive page'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'rejects a runtime with network access enabled',
      async () => {
        apiClient.get.mockResolvedValue({
          data: {
            success: true,
            data: {
              ...runtime,
              policy: {
                ...runtime.policy,
                network: true
              }
            }
          }
        });

        renderPage();

        expect(
          await screen.findByText(
            'Unable to load interactive page'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'validates the isolated runtime contract',
      () => {
        expect(
          validatePublicRuntime(runtime)
        ).toBe(true);

        expect(
          validatePublicRuntime({
            ...runtime,
            document: null
          })
        ).toBe(false);

        expect(
          validatePublicRuntime(null)
        ).toBe(false);
      }
    );

    it(
      'updates the document title',
      async () => {
        const initialTitle =
          document.title;

        const result =
          renderPage();

        await waitFor(() => {
          expect(
            document.title
          ).toContain(
            'Interactive Test'
          );
        });

        result.unmount();

        expect(
          document.title
        ).toBe(
          initialTitle
        );
      }
    );
  }
);
