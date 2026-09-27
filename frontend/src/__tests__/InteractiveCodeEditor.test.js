import React from 'react';

import {
  fireEvent,
  render,
  screen
} from '@testing-library/react';

import InteractiveCodeEditor from
  '../components/InteractiveCodeEditor';

jest.mock(
  '@codemirror/lang-html',
  () => ({
    html: jest.fn(() => [])
  })
);

jest.mock(
  '@codemirror/lang-css',
  () => ({
    css: jest.fn(() => [])
  })
);

jest.mock(
  '@codemirror/lang-javascript',
  () => ({
    javascript: jest.fn(() => [])
  })
);

jest.mock(
  '@uiw/react-codemirror',
  () => {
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
          onChange={event => {
            if (onChange) {
              onChange(
                event.target.value
              );
            }
          }}
        />
      );
    };
  }
);

describe(
  'InteractiveCodeEditor',
  () => {
    it(
      'renders HTML content',
      () => {
        render(
          <InteractiveCodeEditor
            language="html"
            value="<main>HTML</main>"
            onChange={jest.fn()}
          />
        );

        expect(
          screen.getByLabelText(
            'HTML Source'
          )
        ).toHaveValue(
          '<main>HTML</main>'
        );
      }
    );

    it(
      'renders CSS content',
      () => {
        render(
          <InteractiveCodeEditor
            language="css"
            value="body { color: green; }"
            onChange={jest.fn()}
          />
        );

        expect(
          screen.getByLabelText(
            'CSS Source'
          )
        ).toHaveValue(
          'body { color: green; }'
        );
      }
    );

    it(
      'renders JavaScript content',
      () => {
        render(
          <InteractiveCodeEditor
            language="javascript"
            value="document.body.dataset.ready = 'yes';"
            onChange={jest.fn()}
          />
        );

        expect(
          screen.getByLabelText(
            'JavaScript Source'
          )
        ).toBeInTheDocument();
      }
    );

    it(
      'returns updated source',
      () => {
        const onChange =
          jest.fn();

        render(
          <InteractiveCodeEditor
            language="javascript"
            value=""
            onChange={onChange}
          />
        );

        fireEvent.change(
          screen.getByLabelText(
            'JavaScript Source'
          ),
          {
            target: {
              value:
                'console.log("updated");'
            }
          }
        );

        expect(
          onChange
        ).toHaveBeenCalledWith(
          'console.log("updated");'
        );
      }
    );

    it(
      'respects read-only mode',
      () => {
        render(
          <InteractiveCodeEditor
            language="css"
            value="body {}"
            onChange={jest.fn()}
            readOnly
          />
        );

        expect(
          screen.getByLabelText(
            'CSS Source'
          )
        ).toHaveAttribute(
          'readonly'
        );
      }
    );

    it(
      'uses a custom accessible label',
      () => {
        render(
          <InteractiveCodeEditor
            language="html"
            label="Arabic HTML"
            value=""
            onChange={jest.fn()}
          />
        );

        expect(
          screen.getByLabelText(
            'Arabic HTML'
          )
        ).toBeInTheDocument();
      }
    );
  }
);
