import React from 'react';

import {
  fireEvent,
  render,
  screen
} from '@testing-library/react';

import HtmlCodeEditor
  from '../components/HtmlCodeEditor';

jest.mock('@codemirror/lang-html', () => ({
  html: jest.fn(() => [])
}));

jest.mock('@uiw/react-codemirror', () => {
  return function MockCodeMirror({
    value = '',
    onChange,
    editable,
    'aria-label': ariaLabel
  }) {
    return (
      <textarea
        aria-label={ariaLabel}
        value={value}
        readOnly={editable === false}
        onChange={(event) => {
          if (onChange) {
            onChange(event.target.value);
          }
        }}
      />
    );
  };
});

describe('HtmlCodeEditor', () => {
  beforeEach(() => {
    window.URL.createObjectURL = jest.fn(
      () => 'blob:html-draft'
    );

    window.URL.revokeObjectURL = jest.fn();
  });
  it('renders existing HTML source', () => {
    render(
      <HtmlCodeEditor
        value="<h2>Initial HTML</h2>"
        onChange={jest.fn()}
        language="en"
        label="HTML Source (EN)"
      />
    );

    expect(
      screen.getByLabelText('HTML Source (EN)')
    ).toHaveValue(
      '<h2>Initial HTML</h2>'
    );
  });

  it('returns updated HTML source', () => {
    const onChange = jest.fn();

    render(
      <HtmlCodeEditor
        value="<p>Initial</p>"
        onChange={onChange}
        language="en"
        label="HTML Source (EN)"
      />
    );

    fireEvent.change(
      screen.getByLabelText('HTML Source (EN)'),
      {
        target: {
          value: '<section>Updated</section>'
        }
      }
    );

    expect(onChange).toHaveBeenCalledWith(
      '<section>Updated</section>'
    );
  });

  it('supports an Arabic page while code remains editable', () => {
    render(
      <HtmlCodeEditor
        value={'<p dir="rtl">محتوى عربي</p>'}
        onChange={jest.fn()}
        language="ar"
        label="HTML Source (AR)"
      />
    );

    expect(
      screen.getByLabelText('HTML Source (AR)')
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        /HTML code is edited left-to-right/
      )
    ).toBeInTheDocument();
  });

  it('disables download when HTML is empty', () => {
    render(
      <HtmlCodeEditor
        value=""
        onChange={jest.fn()}
        language="fr"
        label="HTML Source (FR)"
      />
    );

    expect(
      screen.getByRole('button', {
        name: 'Download HTML'
      })
    ).toBeDisabled();
  });

  it('enables download when HTML exists', () => {
    render(
      <HtmlCodeEditor
        value="<p>Downloadable</p>"
        onChange={jest.fn()}
        language="en"
      />
    );

    expect(
      screen.getByRole('button', {
        name: 'Download HTML'
      })
    ).toBeEnabled();
  });

  it('respects read-only mode', () => {
    render(
      <HtmlCodeEditor
        value="<p>Read only</p>"
        onChange={jest.fn()}
        language="en"
        label="Read-only HTML"
        readOnly
      />
    );

    expect(
      screen.getByLabelText('Read-only HTML')
    ).toHaveAttribute('readonly');
  });
});
