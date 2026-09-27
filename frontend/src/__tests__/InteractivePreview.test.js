import React from 'react';

import {
  act,
  render,
  screen
} from '@testing-library/react';

import InteractivePreview, {
  normalizeRuntimeMessage,
  normalizeSandbox
} from '../components/InteractivePreview';

describe(
  'InteractivePreview',
  () => {
    it(
      'renders a sandboxed iframe',
      () => {
        render(
          <InteractivePreview
            document="<main>Preview</main>"
            sandbox="allow-scripts"
          />
        );

        const iframe =
          screen.getByTitle(
            'Interactive page preview'
          );

        expect(
          iframe
        ).toHaveAttribute(
          'sandbox',
          'allow-scripts'
        );

        expect(
          iframe
        ).toHaveAttribute(
          'srcdoc',
          '<main>Preview</main>'
        );

        expect(
          iframe
        ).toHaveAttribute(
          'referrerpolicy',
          'no-referrer'
        );
      }
    );

    it(
      'removes prohibited permissions',
      () => {
        render(
          <InteractivePreview
            document=""
            sandbox={
              'allow-scripts '
              + 'allow-same-origin '
              + 'allow-popups '
              + 'allow-forms'
            }
          />
        );

        const iframe =
          screen.getByTitle(
            'Interactive page preview'
          );

        expect(
          iframe
        ).toHaveAttribute(
          'sandbox',
          'allow-scripts allow-forms'
        );

        expect(
          screen.getByText(
            /Unsafe sandbox permissions/
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'never enables same-origin',
      () => {
        expect(
          normalizeSandbox(
            'allow-scripts '
            + 'allow-same-origin'
          )
        ).toBe(
          'allow-scripts'
        );
      }
    );

    it(
      'removes unknown permissions',
      () => {
        expect(
          normalizeSandbox(
            'allow-scripts custom-token'
          )
        ).toBe(
          'allow-scripts'
        );
      }
    );

    it(
      'normalizes allowed runtime messages',
      () => {
        expect(
          normalizeRuntimeMessage({
            source:
              'greendye-interactive-runtime',
            type: 'runtime-error',
            message: 'Test error'
          })
        ).toEqual({
          type: 'runtime-error',
          message: 'Test error'
        });
      }
    );

    it(
      'rejects unsupported messages',
      () => {
        expect(
          normalizeRuntimeMessage({
            source:
              'greendye-interactive-runtime',
            type: 'execute-parent-code',
            message: 'Unsafe'
          })
        ).toBeNull();

        expect(
          normalizeRuntimeMessage({
            source: 'unknown',
            type: 'runtime-error',
            message: 'Unsafe'
          })
        ).toBeNull();
      }
    );

    it(
      'accepts messages only from its iframe',
      () => {
        render(
          <InteractivePreview
            document="<main>Preview</main>"
            sandbox="allow-scripts"
          />
        );

        act(() => {
          window.dispatchEvent(
            new MessageEvent(
              'message',
              {
                source: window,
                data: {
                  source:
                    'greendye-interactive-runtime',
                  type: 'runtime-error',
                  message:
                    'Foreign source error'
                }
              }
            )
          );
        });

        expect(
          screen.queryByText(
            'Foreign source error'
          )
        ).not.toBeInTheDocument();
      }
    );

    it(
      'limits runtime message length',
      () => {
        const normalized =
          normalizeRuntimeMessage({
            source:
              'greendye-interactive-runtime',
            type: 'console',
            message: 'x'.repeat(1000)
          });

        expect(
          normalized.message
        ).toHaveLength(500);
      }
    );
  }
);
