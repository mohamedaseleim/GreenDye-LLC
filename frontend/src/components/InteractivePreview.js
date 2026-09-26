import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import {
  Alert,
  Box,
  Chip,
  Stack,
  Typography
} from '@mui/material';

const ALLOWED_SANDBOX_PERMISSIONS =
  Object.freeze([
    'allow-scripts',
    'allow-forms',
    'allow-downloads'
  ]);

const BLOCKED_SANDBOX_PERMISSIONS =
  Object.freeze([
    'allow-same-origin',
    'allow-top-navigation',
    'allow-top-navigation-by-user-activation',
    'allow-popups',
    'allow-popups-to-escape-sandbox',
    'allow-modals',
    'allow-presentation',
    'allow-pointer-lock'
  ]);

const ALLOWED_MESSAGE_TYPES =
  Object.freeze([
    'runtime-error',
    'console',
    'ready'
  ]);

const normalizeSandbox = value => {
  const requested = String(value || '')
    .split(/\s+/)
    .map(item => item.trim())
    .filter(Boolean);

  const safePermissions =
    requested.filter(permission =>
      ALLOWED_SANDBOX_PERMISSIONS.includes(
        permission
      )
    );

  return Array.from(
    new Set(safePermissions)
  ).join(' ');
};

const normalizeRuntimeMessage = data => {
  if (
    !data
    || typeof data !== 'object'
    || Array.isArray(data)
  ) {
    return null;
  }

  if (
    data.source
    !== 'greendye-interactive-runtime'
  ) {
    return null;
  }

  if (
    !ALLOWED_MESSAGE_TYPES.includes(
      data.type
    )
  ) {
    return null;
  }

  return {
    type: data.type,
    message: String(
      data.message || ''
    ).slice(0, 500)
  };
};

const InteractivePreview = ({
  document = '',
  sandbox = 'allow-scripts',
  title = 'Interactive page preview',
  minHeight = 480,
  showRuntimeMessages = true,
  showSecurityDetails = true
}) => {
  const iframeRef = useRef(null);

  const [
    runtimeMessage,
    setRuntimeMessage
  ] = useState(null);

  const safeSandbox = useMemo(
    () => normalizeSandbox(sandbox),
    [sandbox]
  );

  useEffect(() => {
    const handleMessage = event => {
      if (
        !iframeRef.current
        || event.source
          !== iframeRef.current.contentWindow
      ) {
        return;
      }

      const normalized =
        normalizeRuntimeMessage(
          event.data
        );

      if (!normalized) {
        return;
      }

      setRuntimeMessage(normalized);
    };

    window.addEventListener(
      'message',
      handleMessage
    );

    return () => {
      window.removeEventListener(
        'message',
        handleMessage
      );
    };
  }, []);

  useEffect(() => {
    setRuntimeMessage(null);
  }, [
    document
  ]);

  const hasBlockedPermission =
    BLOCKED_SANDBOX_PERMISSIONS.some(
      permission =>
        String(sandbox || '')
          .split(/\s+/)
          .includes(permission)
    );

  return (
    <Stack spacing={1.5}>
      {showSecurityDetails && (
        <Stack
        direction={{
          xs: 'column',
          sm: 'row'
        }}
        spacing={1}
        alignItems={{
          xs: 'flex-start',
          sm: 'center'
        }}
        justifyContent="space-between"
      >
        <Typography
          variant="subtitle1"
          component="h3"
          fontWeight={600}
        >
          Isolated Preview
        </Typography>

        <Stack
          direction="row"
          spacing={1}
          flexWrap="wrap"
          useFlexGap
        >
          <Chip
            size="small"
            color="success"
            label="Network blocked"
          />

          <Chip
            size="small"
            color="success"
            label="Same origin blocked"
          />

          <Chip
            size="small"
            variant="outlined"
            label={
              safeSandbox
              || 'Scripts disabled'
            }
          />
        </Stack>
      </Stack>

      )}

      {showSecurityDetails
        && hasBlockedPermission
        && (
        <Alert severity="warning">
          Unsafe sandbox permissions were
          removed before rendering.
        </Alert>
      )}

      {showRuntimeMessages
        && runtimeMessage
        && (
          <Alert
            severity={
              runtimeMessage.type
                === 'runtime-error'
                ? 'error'
                : 'info'
            }
          >
            {runtimeMessage.message
              || runtimeMessage.type}
          </Alert>
        )}

      <Box
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
          backgroundColor: '#ffffff'
        }}
      >
        <Box
          component="iframe"
          ref={iframeRef}
          title={title}
          sandbox={safeSandbox}
          srcDoc={
            typeof document === 'string'
              ? document
              : ''
          }
          referrerPolicy="no-referrer"
          loading="lazy"
          sx={{
            display: 'block',
            width: '100%',
            minHeight,
            border: 0,
            backgroundColor: '#ffffff'
          }}
        />
      </Box>
    </Stack>
  );
};

export {
  ALLOWED_MESSAGE_TYPES,
  ALLOWED_SANDBOX_PERMISSIONS,
  BLOCKED_SANDBOX_PERMISSIONS,
  normalizeRuntimeMessage,
  normalizeSandbox
};

export default InteractivePreview;
