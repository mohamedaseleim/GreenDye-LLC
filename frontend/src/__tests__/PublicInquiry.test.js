import React from 'react';

import {
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';

import {
  MemoryRouter
} from 'react-router-dom';

import '../i18n';

import PublicInquiry, {
  SMS_CONSENT_TEXT
} from '../pages/PublicInquiry';

import apiClient from
  '../services/apiClient';

jest.mock(
  '../services/apiClient',
  () => ({
    post: jest.fn()
  })
);

const renderPage = () => render(
  <MemoryRouter>
    <PublicInquiry />
  </MemoryRouter>
);

const completeRequiredFields = () => {
  fireEvent.change(
    screen.getByLabelText(
      /Full Name/i
    ),
    {
      target: {
        value: 'International Customer'
      }
    }
  );

  fireEvent.change(
    screen.getByLabelText(
      /Phone Number with Country Code/i
    ),
    {
      target: {
        value: '+1 202 555 0123'
      }
    }
  );

  fireEvent.change(
    screen.getByRole(
      'textbox',
      {
        name: /Service Request/i
      }
    ),
    {
      target: {
        value:
          'Please provide information about '
          + 'your international services.'
      }
    }
  );
};

describe(
  'PublicInquiry',
  () => {
    beforeEach(() => {
      jest.clearAllMocks();

      apiClient.post.mockResolvedValue({
        data: {
          success: true,
          message:
            'Your service request has been submitted.'
        }
      });
    });

    it(
      'renders a public verifiable consent form',
      () => {
        renderPage();

        expect(
          screen.getByRole(
            'heading',
            {
              name:
                'Service Request and Optional SMS Consent'
            }
          )
        ).toBeInTheDocument();

        const checkbox =
          screen.getByRole(
            'checkbox',
            {
              name:
                'Optional SMS messaging consent'
            }
          );

        expect(
          checkbox
        ).not.toBeChecked();

        expect(
          checkbox
        ).not.toBeRequired();

        expect(
          screen.getByText(
            SMS_CONSENT_TEXT
          )
        ).toBeInTheDocument();

        expect(
          screen.getByRole(
            'link',
            {
              name:
                'Terms and Conditions'
            }
          )
        ).toHaveAttribute(
          'href',
          '/terms'
        );

        expect(
          screen.getByRole(
            'link',
            {
              name:
                'Privacy Policy'
            }
          )
        ).toHaveAttribute(
          'href',
          '/privacy'
        );

        expect(
          screen.getByText(
            /Providing a phone number does not constitute consent/
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            /SMS consent is optional and is not required/
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'submits successfully without SMS consent',
      async () => {
        renderPage();
        completeRequiredFields();

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                'Submit Service Request'
            }
          )
        );

        await waitFor(() => {
          expect(
            apiClient.post
          ).toHaveBeenCalledTimes(1);
        });

        const [
          url,
          payload
        ] = apiClient.post.mock.calls[0];

        expect(url).toBe(
          '/public-inquiries'
        );

        expect(payload).toEqual(
          expect.objectContaining({
            fullName:
              'International Customer',
            phone:
              '+1 202 555 0123',
            smsConsent: false,
            companyWebsite: ''
          })
        );

        expect(
          Number.isSafeInteger(
            payload.formStartedAt
          )
        ).toBe(true);

        expect(
          await screen.findByRole(
            'status'
          )
        ).toHaveTextContent(
          'Your service request has been submitted.'
        );
      }
    );

    it(
      'records active optional SMS consent',
      async () => {
        renderPage();
        completeRequiredFields();

        fireEvent.click(
          screen.getByRole(
            'checkbox',
            {
              name:
                'Optional SMS messaging consent'
            }
          )
        );

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                'Submit Service Request'
            }
          )
        );

        await waitFor(() => {
          expect(
            apiClient.post
          ).toHaveBeenCalledTimes(1);
        });

        expect(
          apiClient.post.mock.calls[0][1]
        ).toEqual(
          expect.objectContaining({
            smsConsent: true
          })
        );
      }
    );

    it(
      'shows a safe error message',
      async () => {
        apiClient.post.mockRejectedValue({
          response: {
            data: {
              message:
                'Please review the submitted information.'
            }
          }
        });

        renderPage();
        completeRequiredFields();

        fireEvent.click(
          screen.getByRole(
            'button',
            {
              name:
                'Submit Service Request'
            }
          )
        );

        expect(
          await screen.findByRole(
            'status'
          )
        ).toHaveTextContent(
          'Please review the submitted information.'
        );
      }
    );
  }
);
