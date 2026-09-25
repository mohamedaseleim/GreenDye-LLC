import React from 'react';

import {
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';

import AdminInteractivePages, {
  normalizePage
} from '../pages/AdminInteractivePages';

import adminService from
  '../services/adminService';

jest.mock(
  '../services/adminService',
  () => ({
    getInteractivePages: jest.fn(),
    previewInteractivePage: jest.fn(),
    createInteractivePage: jest.fn(),
    updateInteractivePage: jest.fn(),
    deleteInteractivePage: jest.fn(),
    publishInteractivePage: jest.fn(),
    unpublishInteractivePage: jest.fn()
  })
);

jest.mock(
  '../services/errorReporter',
  () => ({
    reportError: jest.fn()
  })
);

jest.mock(
  'react-toastify',
  () => ({
    toast: {
      success: jest.fn(),
      error: jest.fn(),
      warning: jest.fn()
    }
  })
);

jest.mock(
  '../components/InteractiveCodeEditor',
  () => {
    return function MockEditor({
      label,
      value,
      onChange
    }) {
      return (
        <textarea
          aria-label={label}
          value={value || ''}
          onChange={event =>
            onChange(
              event.target.value
            )
          }
        />
      );
    };
  }
);

jest.mock(
  '../components/InteractivePreview',
  () => {
    return function MockPreview({
      document,
      sandbox
    }) {
      return (
        <div>
          <span>
            Preview sandbox: {sandbox}
          </span>
          <span>
            {document}
          </span>
        </div>
      );
    };
  }
);

const pagesResponse = {
  success: true,
  data: [
    {
      _id: 'page-1',
      slug: 'interactive-test',
      title: {
        en: 'Interactive Test'
      },
      description: {
        en: ''
      },
      html: {
        en: '<main>Test</main>'
      },
      css: {
        en: ''
      },
      javascript: {
        en: ''
      },
      runtime: {
        allowScripts: true,
        allowForms: false,
        allowDownloads: false
      },
      status: 'draft',
      version: 2,
      isActive: true,
      showInHeader: true,
      showInFooter: false,
      menuOrder: 40,
      updatedAt:
        '2026-09-24T10:00:00.000Z'
    }
  ]
};

describe(
  'AdminInteractivePages navigation helpers',
  () => {
    it(
      'restores navigation options from an existing page',
      () => {
        const normalized =
          normalizePage(
            pagesResponse.data[0]
          );

        expect(
          normalized.showInHeader
        ).toBe(true);

        expect(
          normalized.showInFooter
        ).toBe(false);

        expect(
          normalized.menuOrder
        ).toBe(40);
      }
    );

    it(
      'uses safe navigation defaults for missing values',
      () => {
        const normalized =
          normalizePage({
            slug: 'legacy-page'
          });

        expect(
          normalized.showInHeader
        ).toBe(false);

        expect(
          normalized.showInFooter
        ).toBe(false);

        expect(
          normalized.menuOrder
        ).toBe(0);
      }
    );
  }
);

describe(
  'AdminInteractivePages',
  () => {
    beforeEach(() => {
      jest.clearAllMocks();

      adminService
        .getInteractivePages
        .mockResolvedValue(
          pagesResponse
        );

      adminService
        .previewInteractivePage
        .mockResolvedValue({
          success: true,
          data: {
            document:
              '<!doctype html><main>Preview</main>',
            sandbox: 'allow-scripts',
            language: 'en'
          }
        });

      adminService
        .createInteractivePage
        .mockResolvedValue({
          success: true
        });

      adminService
        .updateInteractivePage
        .mockResolvedValue({
          success: true
        });
    });

    it(
      'loads interactive pages',
      async () => {
        render(
          <AdminInteractivePages />
        );

        expect(
          await screen.findByText(
            'interactive-test'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            'Interactive Test'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText('2')
        ).toBeInTheDocument();
      }
    );

    it(
      'opens the create dialog',
      async () => {
        render(
          <AdminInteractivePages />
        );

        await screen.findByText(
          'interactive-test'
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                /Add Interactive Page/i
            }
          )
        );

        expect(
          screen.getByText(
            'Add Interactive Page',
            {
              selector: 'h2'
            }
          )
        ).toBeInTheDocument();

        expect(
          screen.getByLabelText(
            'Slug'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByRole(
            'checkbox',
            {
              name: 'Show in header'
            }
          )
        ).not.toBeChecked();

        expect(
          screen.getByRole(
            'checkbox',
            {
              name: 'Show in footer'
            }
          )
        ).not.toBeChecked();

        expect(
          screen.getByLabelText(
            'Menu order'
          )
        ).toHaveValue(0);
      }
    );

    it(
      'creates a backend preview',
      async () => {
        render(
          <AdminInteractivePages />
        );

        await screen.findByText(
          'interactive-test'
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                /Add Interactive Page/i
            }
          )
        );

        fireEvent.change(
          screen.getByLabelText(
            'Slug'
          ),
          {
            target: {
              value: 'preview-test'
            }
          }
        );

        fireEvent.change(
          screen.getByLabelText(
            'Title (EN)'
          ),
          {
            target: {
              value: 'Preview Test'
            }
          }
        );

        fireEvent.change(
          screen.getByLabelText(
            'HTML Source (EN)'
          ),
          {
            target: {
              value:
                '<main>Preview</main>'
            }
          }
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name: /^Preview$/
            }
          )
        );

        await waitFor(() => {
          expect(
            adminService
              .previewInteractivePage
          ).toHaveBeenCalled();
        });

        expect(
          await screen.findByText(
            'Preview sandbox: allow-scripts'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'does not expose same-origin permission',
      async () => {
        render(
          <AdminInteractivePages />
        );

        await screen.findByText(
          'interactive-test'
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                /Add Interactive Page/i
            }
          )
        );

        expect(
          screen.queryByLabelText(
            /same-origin/i
          )
        ).not.toBeInTheDocument();

        expect(
          screen.getByText(
            /same-origin access always remain blocked/i
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'preserves language content while switching tabs',
      async () => {
        render(
          <AdminInteractivePages />
        );

        await screen.findByText(
          'interactive-test'
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                /Add Interactive Page/i
            }
          )
        );

        fireEvent.change(
          screen.getByLabelText(
            'HTML Source (EN)'
          ),
          {
            target: {
              value:
                '<main>English</main>'
            }
          }
        );

        fireEvent.click(
          screen.getByRole(
            'tab',
            {
              name: 'Arabic'
            }
          )
        );

        fireEvent.change(
          screen.getByLabelText(
            'HTML Source (AR)'
          ),
          {
            target: {
              value:
                '<main>العربية</main>'
            }
          }
        );

        fireEvent.click(
          screen.getByRole(
            'tab',
            {
              name: 'English'
            }
          )
        );

        expect(
          screen.getByLabelText(
            'HTML Source (EN)'
          )
        ).toHaveValue(
          '<main>English</main>'
        );
      }
    );
  }
);
