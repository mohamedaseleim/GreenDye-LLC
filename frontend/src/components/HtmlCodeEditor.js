import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { Box, FormHelperText, Typography } from '@mui/material';

const HtmlCodeEditor = ({
  label,
  value = '',
  onChange,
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

  const handleChange = (nextValue) => {
    if (typeof onChange === 'function') {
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
          fontWeight: 500
        }}
      >
        {label}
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
          value={value || ''}
          height="auto"
          minHeight={minHeight}
          extensions={extensions}
          onChange={handleChange}
          editable={!readOnly}
          readOnly={readOnly}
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
          aria-label={label}
        />
      </Box>

      {helperText && (
        <FormHelperText error={error}>
          {helperText}
        </FormHelperText>
      )}
    </Box>
  );
};

export default HtmlCodeEditor;
