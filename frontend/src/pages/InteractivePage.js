import React, {
  useEffect,
  useState
} from 'react';

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography
} from '@mui/material';

import {
  Link,
  useParams
} from 'react-router-dom';

import apiClient from
  '../services/apiClient';

import {
  reportError
} from '../services/errorReporter';

import {
  useLanguage
} from '../contexts/LanguageContext';

import InteractivePreview from
  '../components/InteractivePreview';

const DEFAULT_DOCUMENT_TITLE =
  'GreenDye for Training and Consultancy';

const PUBLIC_RUNTIME_FIELDS =
  Object.freeze([
    'slug',
    'title',
    'description',
    'language',
    'document',
    'sandbox',
    'contentSecurityPolicy',
    'policy',
    'version',
    'publishedAt',
    'updatedAt'
  ]);

const validatePublicRuntime = data => {
  if (
    !data
    || typeof data !== 'object'
    || Array.isArray(data)
  ) {
    return false;
  }

  for (
    const field
    of PUBLIC_RUNTIME_FIELDS
  ) {
    if (
      !Object.prototype
        .hasOwnProperty.call(
          data,
          field
        )
    ) {
      return false;
    }
  }

  if (
    typeof data.document !== 'string'
    || typeof data.sandbox !== 'string'
  ) {
    return false;
  }

  const sandboxPermissions =
    data.sandbox
      .split(/\s+/)
      .filter(Boolean);

  if (
    sandboxPermissions.includes(
      'allow-same-origin'
    )
  ) {
    return false;
  }

  if (
    data.policy?.network !== false
    || data.policy?.sameOrigin !== false
  ) {
    return false;
  }

  return true;
};

const InteractivePage = () => {
  const {
    slug
  } = useParams();

  const {
    language
  } = useLanguage();

  const [
    page,
    setPage
  ] = useState(null);

  const [
    loading,
    setLoading
  ] = useState(true);

  const [
    error,
    setError
  ] = useState('');

  useEffect(() => {
    let active = true;

    const loadPage = async () => {
      try {
        setLoading(true);
        setError('');
        setPage(null);

        const response =
          await apiClient.get(
            `/interactive-pages/${
              encodeURIComponent(slug || '')
            }`,
            {
              params: {
                language
              }
            }
          );

        const runtime =
          response?.data?.data;

        if (
          response?.data?.success !== true
          || !validatePublicRuntime(runtime)
        ) {
          throw new Error(
            'Invalid public Interactive Page runtime'
          );
        }

        if (active) {
          setPage(runtime);
        }
      } catch (requestError) {
        reportError(
          'interactivePage.public.fetch.failed',
          requestError
        );

        if (active) {
          const status =
            requestError?.response?.status;

          setError(
            status === 404
              ? 'Interactive page not found'
              : (
                requestError?.response
                  ?.data?.message
                || 'Unable to load interactive page'
              )
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadPage();

    return () => {
      active = false;
    };
  }, [
    slug,
    language
  ]);

  useEffect(() => {
    if (!page) {
      return undefined;
    }

    const previousTitle =
      document.title;

    const metaDescription =
      document.querySelector(
        'meta[name="description"]'
      );

    const previousDescription =
      metaDescription?.getAttribute(
        'content'
      );

    document.title =
      page.title
        ? (
          `${page.title} - `
          + DEFAULT_DOCUMENT_TITLE
        )
        : DEFAULT_DOCUMENT_TITLE;

    if (
      metaDescription
      && page.description
    ) {
      metaDescription.setAttribute(
        'content',
        page.description
      );
    }

    return () => {
      document.title =
        previousTitle
        || DEFAULT_DOCUMENT_TITLE;

      if (
        metaDescription
        && previousDescription !== null
      ) {
        metaDescription.setAttribute(
          'content',
          previousDescription
        );
      }
    };
  }, [
    page
  ]);

  if (loading) {
    return (
      <Container
        maxWidth="lg"
        sx={{
          py: 8,
          textAlign: 'center'
        }}
      >
        <CircularProgress />

        <Typography
          sx={{
            mt: 2
          }}
        >
          Loading interactive page...
        </Typography>
      </Container>
    );
  }

  if (error || !page) {
    return (
      <Container
        maxWidth="md"
        sx={{
          py: 8
        }}
      >
        <Paper
          variant="outlined"
          sx={{
            p: 4,
            textAlign: 'center'
          }}
        >
          <Alert
            severity="error"
            sx={{
              mb: 3
            }}
          >
            {
              error
              || 'Interactive page not found'
            }
          </Alert>

          <Button
            component={Link}
            to="/"
            variant="contained"
          >
            Go to Home
          </Button>
        </Paper>
      </Container>
    );
  }

  return (
    <Container
      maxWidth="xl"
      sx={{
        py: {
          xs: 3,
          md: 5
        }
      }}
    >
      <Stack spacing={3}>
        <Box>
          <Typography
            variant="h3"
            component="h1"
            color="primary.main"
            gutterBottom
          >
            {page.title || page.slug}
          </Typography>

          {page.description && (
            <Typography
              variant="body1"
              color="text.secondary"
            >
              {page.description}
            </Typography>
          )}
        </Box>

        <InteractivePreview
          document={page.document}
          sandbox={page.sandbox}
          title={
            `${
              page.title
              || page.slug
            } interactive content`
          }
          minHeight={640}
          showRuntimeMessages
        />

        <Typography
          variant="caption"
          color="text.secondary"
          textAlign="center"
        >
          Version {page.version}
        </Typography>
      </Stack>
    </Container>
  );
};

export {
  DEFAULT_DOCUMENT_TITLE,
  PUBLIC_RUNTIME_FIELDS,
  validatePublicRuntime
};

export default InteractivePage;
