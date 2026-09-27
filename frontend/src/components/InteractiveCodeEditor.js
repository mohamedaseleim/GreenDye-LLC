import React, {
  useMemo
} from 'react';

import CodeMirror from '@uiw/react-codemirror';

import {
  html
} from '@codemirror/lang-html';

import {
  css
} from '@codemirror/lang-css';

import {
  javascript
} from '@codemirror/lang-javascript';

import {
  Box,
  FormHelperText,
  Typography
} from '@mui/material';

const EDITOR_LANGUAGES = {
  html: {
    label: 'HTML',
    extension: () =>
      html({
        matchClosingTags: true,
        autoCloseTags: true
      })
  },

  css: {
    label: 'CSS',
    extension: () => css()
  },

  javascript: {
    label: 'JavaScript',
    extension: () =>
      javascript({
        jsx: false,
        typescript: false
      })
  }
};

const InteractiveCodeEditor = ({
  language = 'html',
  label,
  value = '',
  onChange,
  readOnly = false,
  minHeight = '360px',
  helperText = '',
  error = false
}) => {
  const configuration =
    EDITOR_LANGUAGES[language]
    || EDITOR_LANGUAGES.html;

  const extensions = useMemo(
    () => [
      configuration.extension()
    ],
    [
      configuration
    ]
  );

  const accessibleLabel =
    label
    || `${configuration.label} Source`;

  const handleChange = nextValue => {
    if (
      !readOnly
      && typeof onChange === 'function'
    ) {
      onChange(nextValue);
    }
  };

  return (
    <Box
      dir="ltr"
      sx={{
        width: '100%'
      }}
    >
      <Typography
        component="label"
        variant="body2"
        sx={{
          display: 'block',
          mb: 0.75,
          color: error
            ? 'error.main'
            : 'text.secondary',
          fontWeight: 600
        }}
      >
        {accessibleLabel}
      </Typography>

      <Box
        sx={{
          border: '1px solid',
          borderColor: error
            ? 'error.main'
            : 'divider',
          borderRadius: 1,
          overflow: 'hidden',
          backgroundColor: '#ffffff',

          '&:focus-within': {
            borderColor: error
              ? 'error.main'
              : 'primary.main',

            boxShadow: theme =>
              `0 0 0 1px ${
                error
                  ? theme.palette.error.main
                  : theme.palette.primary.main
              }`
          },

          '& .cm-editor': {
            minHeight
          },

          '& .cm-scroller': {
            minHeight,
            overflow: 'auto',
            fontFamily:
              '"Roboto Mono", '
              + '"Courier New", '
              + 'monospace',
            fontSize: '14px',
            lineHeight: 1.55
          },

          '& .cm-content': {
            minHeight,
            direction: 'ltr',
            textAlign: 'left'
          },

          '& .cm-gutters': {
            minHeight,
            backgroundColor: '#f7f7f7',
            borderRight: '1px solid',
            borderRightColor: 'divider'
          },

          '& .cm-focused': {
            outline: 'none'
          }
        }}
      >
        <CodeMirror
          value={
            typeof value === 'string'
              ? value
              : ''
          }
          height="auto"
          minHeight={minHeight}
          extensions={extensions}
          onChange={handleChange}
          editable={!readOnly}
          readOnly={readOnly}
          aria-label={accessibleLabel}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            highlightSpecialChars: true,
            history: true,
            foldGutter: true,
            drawSelection: true,
            dropCursor: true,
            allowMultipleSelections: true,
            indentOnInput: true,
            bracketMatching: true,
            closeBrackets: true,
            autocompletion: true,
            rectangularSelection: true,
            crosshairCursor: true,
            highlightActiveLine: true,
            highlightSelectionMatches: true,
            closeBracketsKeymap: true,
            defaultKeymap: true,
            searchKeymap: true,
            historyKeymap: true,
            foldKeymap: true,
            completionKeymap: true,
            lintKeymap: true
          }}
        />
      </Box>

      <FormHelperText error={error}>
        Code is edited left-to-right.
      </FormHelperText>

      {helperText && (
        <FormHelperText error={error}>
          {helperText}
        </FormHelperText>
      )}
    </Box>
  );
};

export {
  EDITOR_LANGUAGES
};

export default InteractiveCodeEditor;
