import React from 'react';

import {
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';

import i18n from '../i18n';

import Contact, {
  contactErrorKey
} from '../pages/Contact';

import apiClient from
  '../services/apiClient';

import { toast } from 'react-toastify';

jest.mock(
  '../services/apiClient',
  () => ({
    get: jest.fn(),
    post: jest.fn()
  })
);

jest.mock(
  'react-toastify',
  () => ({
    toast: {
      success: jest.fn(),
      error: jest.fn()
    }
  })
);

const settings = {
  data: {
    data: {
      contactPage: {
        email: 'office@example.com',
        phone: '+1 202 555 0123',
        address: '1209 Example Road, Albuquerque, NM, USA',
        officeHours: {
          en: 'Monday - Friday: 9:00 AM - 6:00 PM',
          ar: 'الاثنين - الجمعة: 9:00 صباحًا - 6:00 مساءً',
          fr: ''
        }
      },
      socialMedia: {}
    }
  }
};

const fillForm = () => {
  fireEvent.change(
    screen.getByRole('textbox', { name: /الاسم/ }),
    { target: { value: 'Visitor' } }
  );

  fireEvent.change(
    screen.getByRole('textbox', { name: /البريد الإلكتروني/ }),
    { target: { value: 'visitor@example.com' } }
  );

  fireEvent.change(
    screen.getByRole('textbox', { name: /الموضوع/ }),
    { target: { value: 'Question' } }
  );

  fireEvent.change(
    screen.getByRole('textbox', { name: /الرسالة/ }),
    { target: { value: 'Hello there' } }
  );
};

describe(
  'Contact',
  () => {
    beforeEach(() => {
      jest.clearAllMocks();
      apiClient.get.mockResolvedValue(settings);
    });

    afterEach(async () => {
      await i18n.changeLanguage('en');
    });

    it(
      'shows the page in Arabic',
      async () => {
        await i18n.changeLanguage('ar');
        render(<Contact />);

        expect(
          await screen.findByRole(
            'heading',
            { level: 1, name: 'اتصل بنا' }
          )
        ).toBeInTheDocument();

        expect(
          screen.getByRole(
            'heading',
            { name: 'أرسل لنا رسالة' }
          )
        ).toBeInTheDocument();

        expect(
          screen.getByRole(
            'button',
            { name: 'إرسال الرسالة' }
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            'الاثنين - الجمعة: 9:00 صباحًا - 6:00 مساءً'
          )
        ).toBeInTheDocument();

        expect(
          screen.getByText(
            '1209 Example Road, Albuquerque, NM, USA'
          )
        ).toHaveAttribute('dir', 'auto');

        expect(
          screen.getByText('+1 202 555 0123')
        ).toHaveAttribute('dir', 'ltr');
      }
    );

    it(
      'falls back to the English office hours when a translation is empty',
      async () => {
        await i18n.changeLanguage('fr');
        render(<Contact />);

        expect(
          await screen.findByText(
            'Monday - Friday: 9:00 AM - 6:00 PM'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'confirms a sent message in the visitor language',
      async () => {
        await i18n.changeLanguage('ar');
        apiClient.post.mockResolvedValue({
          data: {
            success: true,
            message: 'Message received successfully'
          }
        });

        render(<Contact />);
        await screen.findByRole('heading', { level: 1 });
        fillForm();

        fireEvent.click(
          screen.getByRole(
            'button',
            { name: 'إرسال الرسالة' }
          )
        );

        await waitFor(() => {
          expect(
            toast.success
          ).toHaveBeenCalledWith(
            'تم إرسال رسالتك بنجاح، وسنرد عليك قريبًا.'
          );
        });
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

        expect(contactErrorKey(
          failure(429, 'Too many requests')
        )).toBe('ct_errRate');

        expect(contactErrorKey(
          failure(400, 'Please provide a valid email address')
        )).toBe('ct_errEmail');

        expect(contactErrorKey(
          failure(400, 'One or more fields exceed the allowed length')
        )).toBe('ct_errLength');

        expect(contactErrorKey(
          failure(400, 'Name, email, subject and message are required')
        )).toBe('ct_errRequired');

        expect(contactErrorKey(
          failure(500, 'Server error')
        )).toBe('ct_error');

        expect(contactErrorKey(
          new Error('Network Error')
        )).toBe('ct_error');
      }
    );
  }
);
