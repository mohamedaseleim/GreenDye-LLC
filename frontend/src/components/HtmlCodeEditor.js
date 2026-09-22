import React, {
  useCallback,
  useMemo
} from 'react';

import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';

import {
  Box,
  Button,
  FormHelperText,
  Stack,
  Typography
} from '@mui/material';

const cleanFilePart = (value, fallback) => {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || fallback;
};

const HtmlCodeEditor = ({
  label = 'HTML Source',
  value = '',
  onChange,
  language = 'en',
  fileName = 'page-draft',
  minHeight = '360px',
  readOnly = false,
  helperText = '',
  error = false
}) => {
  const extensions = useMemo(
    () => [
      html({
        matchClosingTags: true,
        autoCloseTags: true
      })
    ],
    []
  );

  const normalizedValue =
    typeof value === 'string'
      ? value
      : '';

  const handleChange = useCallback(
    (nextValue) => {
      if (
        !readOnly &&
        typeof onChange === 'function'
      ) {
        onChange(nextValue);
      }
    },
    [onChange, readOnly]
  );

  const handleDownload = useCallback(() => {
    if (!normalizedValue.trim()) {
      return;
    }

    const safeName = cleanFilePart(
      fileName,
      'page-draft'
    );

    const safeLanguage = cleanFilePart(
      language,
      'en'
    );

    const blob = new Blob(
      [normalizedValue],
      {
        type: 'text/html;charset=utf-8'
      }
    );

    const objectUrl =
      window.URL.createObjectURL(blob);

    const anchor =
      document.createElement('a');

    anchor.href = objectUrl;
    anchor.download =
      `${safeName}-${safeLanguage}.html`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    window.URL.revokeObjectURL(objectUrl);
  }, [
    fileName,
    language,
    normalizedValue
  ]);

  return (
    <Box
      dir="ltr"
      sx={{ width: '100%' }}
    >
      <Stack
        direction={{
          xs: 'column',
          sm: 'row'
        }}
        spacing={1}
        alignItems={{
          xs: 'stretch',
          sm: 'center'
        }}
        justifyContent="space-between"
        sx={{ mb: 0.75 }}
      >
        <Typography
          component="label"
          variant="body2"
          sx={{
            color: error
              ? 'error.main'
              : 'text.secondary',
            fontWeight: 500
          }}
        >
          {label}
        </Typography>

        <Button
          type="button"
          size="small"
          variant="outlined"
          onClick={handleDownload}
          disabled={!normalizedValue.trim()}
        >
          Download HTML
        </Button>
      </Stack>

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

            boxShadow: (theme) =>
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
              '"Roboto Mono", "Courier New", monospace',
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
          value={normalizedValue}
          height="auto"
          minHeight={minHeight}
          extensions={extensions}
          onChange={handleChange}
          editable={!readOnly}
          readOnly={readOnly}
          aria-label={label}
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
        HTML code is edited left-to-right
        {language === 'ar'
          ? ', including Arabic page source.'
          : '.'}
      </FormHelperText>

      {helperText && (
        <FormHelperText error={error}>
          {helperText}
        </FormHelperText>
      )}
    </Box>
  );
};

export default HtmlCodeEditor;
