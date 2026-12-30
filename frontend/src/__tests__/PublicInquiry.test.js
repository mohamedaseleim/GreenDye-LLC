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
  SMS_CONSENT_TEXT,
  inquiryErrorKey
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

        const consentText =
          screen.getByText(
            SMS_CONSENT_TEXT
          );

        expect(
          consentText
        ).toHaveAttribute('dir', 'ltr');

        expect(
          consentText
        ).toHaveAttribute('lang', 'en');

        // The English SMS note is an empty string on purpose; it must not
        // fall back to printing the key name.
        expect(
          screen.queryByText(/inq_smsEnglishNote/)
        ).not.toBeInTheDocument();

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
          'Unable to submit your request. Please try again.'
        );
      }
    );

    it(
      'shows a translated rate-limit message',
      async () => {
        apiClient.post.mockRejectedValue({
          response: {
            status: 429,
            data: {
              message:
                'Too many requests. Please try again later.'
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
          'Too many requests. Please wait a few minutes and try again.'
        );
      }
    );

    it(
      'maps server errors to translation keys',
      () => {
        const failure = (status, message) => ({
          response: {
            status,
            data: { message }
          }
        });

        expect(inquiryErrorKey(
          failure(429, 'Too many requests.')
        )).toBe('inq_errRate');

        expect(inquiryErrorKey(
          failure(
            400,
            'phone must include an international '
            + 'country code beginning with +'
          )
        )).toBe('inq_errPhone');

        expect(inquiryErrorKey(
          failure(400, 'fullName is required')
        )).toBe('inq_errName');

        expect(inquiryErrorKey(
          failure(
            400,
            'request is shorter than allowed'
          )
        )).toBe('inq_errRequest');

        expect(inquiryErrorKey({
          response: {
            status: 403,
            data: {
              code: 'RESTRICTED_COUNTRY',
              message: 'Unable to accept'
            }
          }
        })).toBe('inq_errCountry');

        expect(inquiryErrorKey(
          failure(403, 'Forbidden')
        )).toBe('inq_error');

        expect(inquiryErrorKey(
          failure(500, 'Server error')
        )).toBe('inq_error');

        expect(inquiryErrorKey(
          new Error('Network Error')
        )).toBe('inq_error');
      }
    );
  }
);
