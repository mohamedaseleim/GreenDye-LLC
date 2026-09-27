import React, {
  useEffect,
  useState
} from 'react';

import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Publish as PublishIcon,
  Unpublished as UnpublishIcon
} from '@mui/icons-material';

import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography
} from '@mui/material';

import {
  toast
} from 'react-toastify';

import adminService from
  '../services/adminService';

import {
  reportError
} from '../services/errorReporter';

import InteractiveCodeEditor from
  '../components/InteractiveCodeEditor';

import InteractivePreview from
  '../components/InteractivePreview';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'Arabic' },
  { value: 'fr', label: 'French' }
];

const EDITOR_TABS = [
  'html',
  'css',
  'javascript',
  'preview'
];

const emptyLocalized = () => ({
  en: '',
  ar: '',
  fr: ''
});

const emptyForm = () => ({
  slug: '',
  title: emptyLocalized(),
  description: emptyLocalized(),
  html: emptyLocalized(),
  css: emptyLocalized(),
  javascript: emptyLocalized(),
  isActive: true,
  showInHeader: false,
  showInFooter: false,
  menuOrder: 0,
  runtime: {
    allowScripts: true,
    allowForms: false,
    allowDownloads: false
  }
});

const normalizePage = page => ({
  slug: page?.slug || '',

  title: {
    ...emptyLocalized(),
    ...(page?.title || {})
  },

  description: {
    ...emptyLocalized(),
    ...(page?.description || {})
  },

  html: {
    ...emptyLocalized(),
    ...(page?.html || {})
  },

  css: {
    ...emptyLocalized(),
    ...(page?.css || {})
  },

  javascript: {
    ...emptyLocalized(),
    ...(page?.javascript || {})
  },

  isActive:
    page?.isActive !== false,

  showInHeader:
    page?.showInHeader === true,

  showInFooter:
    page?.showInFooter === true,

  menuOrder:
    Number.isInteger(page?.menuOrder)
      ? page.menuOrder
      : 0,

  runtime: {
    allowScripts:
      page?.runtime?.allowScripts !== false,

    allowForms:
      page?.runtime?.allowForms === true,

    allowDownloads:
      page?.runtime?.allowDownloads === true
  }
});

const firstTitle = page =>
  page?.title?.en
  || page?.title?.ar
  || page?.title?.fr
  || page?.slug
  || 'Untitled';

const AdminInteractivePages = () => {
  const [
    pages,
    setPages
  ] = useState([]);

  const [
    loading,
    setLoading
  ] = useState(true);

  const [
    saving,
    setSaving
  ] = useState(false);

  const [
    previewLoading,
    setPreviewLoading
  ] = useState(false);

  const [
    openDialog,
    setOpenDialog
  ] = useState(false);

  const [
    selectedPage,
    setSelectedPage
  ] = useState(null);

  const [
    activeLanguage,
    setActiveLanguage
  ] = useState('en');

  const [
    activeEditor,
    setActiveEditor
  ] = useState('html');

  const [
    formData,
    setFormData
  ] = useState(emptyForm);

  const [
    preview,
    setPreview
  ] = useState(null);

  const fetchPages = async () => {
    try {
      setLoading(true);

      const response =
        await adminService.getInteractivePages();

      setPages(
        response?.data || []
      );
    } catch (error) {
      reportError(
        'interactivePages.fetch.failed',
        error
      );

      toast.error(
        'Failed to load interactive pages'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const openCreateDialog = () => {
    setSelectedPage(null);
    setFormData(emptyForm());
    setActiveLanguage('en');
    setActiveEditor('html');
    setPreview(null);
    setOpenDialog(true);
  };

  const openEditDialog = page => {
    setSelectedPage(page);
    setFormData(
      normalizePage(page)
    );
    setActiveLanguage('en');
    setActiveEditor('html');
    setPreview(null);
    setOpenDialog(true);
  };

  const closeDialog = () => {
    if (saving || previewLoading) {
      return;
    }

    setOpenDialog(false);
    setSelectedPage(null);
    setPreview(null);
  };

  const updateLocalized = (
    field,
    value
  ) => {
    setFormData(previous => ({
      ...previous,
      [field]: {

        ...previous[field],
        [activeLanguage]: value

      }
    }));
  };

  const updateRuntime = (
    field,
    checked
  ) => {
    setFormData(previous => ({
      ...previous,
      runtime: {
        ...previous.runtime,
        [field]: checked

      }
    }));
  };

  const validateForm = () => {
    if (!formData.slug.trim()) {
      toast.error('Slug is required');
      return false;
    }

    const hasTitle =
      LANGUAGES.some(
        item =>
          formData.title[
            item.value
          ]?.trim()
      );

    if (!hasTitle) {
      toast.error(
        'At least one localized title is required'
      );

      return false;
    }

    const hasHtml =
      LANGUAGES.some(
        item =>
          formData.html[
            item.value
          ]?.trim()
      );

    if (!hasHtml) {
      toast.error(
        'At least one localized HTML document is required'
      );

      return false;
    }

    if (
      !Number.isInteger(
        formData.menuOrder
      )
      || formData.menuOrder < 0
      || formData.menuOrder > 10000
    ) {
      toast.error(
        'Menu order must be an integer '
        + 'between 0 and 10000'
      );

      return false;
    }

    return true;
  };

  const createPreview = async () => {
    if (!validateForm()) {
      return;
    }

    try {
      setPreviewLoading(true);

      const response =
        await adminService.previewInteractivePage({
          title: formData.title,
          html: formData.html,
          css: formData.css,
          javascript:
            formData.javascript,
          runtime: formData.runtime,
          language: activeLanguage
        });

      setPreview(
        response?.data || null
      );

      setActiveEditor('preview');
    } catch (error) {
      reportError(
        'interactivePages.preview.failed',
        error
      );

      toast.error(
        error?.response?.data?.message
        || 'Failed to create isolated preview'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const savePage = async () => {
    if (!validateForm()) {
      return;
    }

    try {
      setSaving(true);

      if (selectedPage?._id) {
        await adminService.updateInteractivePage(
          selectedPage._id,
          formData
        );

        toast.success(
          'Interactive page updated'
        );
      } else {
        await adminService.createInteractivePage(
          formData
        );

        toast.success(
          'Interactive page created'
        );
      }

      setOpenDialog(false);
      setSelectedPage(null);
      setPreview(null);

      await fetchPages();
    } catch (error) {
      reportError(
        'interactivePages.save.failed',
        error
      );

      toast.error(
        error?.response?.data?.message
        || 'Failed to save interactive page'
      );
    } finally {
      setSaving(false);
    }
  };

  const deletePage = async page => {
    if (
      !window.confirm(
        `Delete interactive page "${page.slug}"?`
      )
    ) {
      return;
    }

    try {
      await adminService.deleteInteractivePage(
        page._id
      );

      toast.success(
        'Interactive page deleted'
      );

      await fetchPages();
    } catch (error) {
      reportError(
        'interactivePages.delete.failed',
        error
      );

      toast.error(
        'Failed to delete interactive page'
      );
    }
  };

  const publishPage = async page => {
    try {
      await adminService.publishInteractivePage(
        page._id
      );

      toast.success(
        'Interactive page published'
      );

      await fetchPages();
    } catch (error) {
      reportError(
        'interactivePages.publish.failed',
        error
      );

      toast.error(
        'Failed to publish interactive page'
      );
    }
  };

  const unpublishPage = async page => {
    try {
      await adminService.unpublishInteractivePage(
        page._id
      );

      toast.success(
        'Interactive page returned to draft'
      );

      await fetchPages();
    } catch (error) {
      reportError(
        'interactivePages.unpublish.failed',
        error
      );

      toast.error(
        'Failed to unpublish interactive page'
      );
    }
  };

  const currentValue =
    formData[activeEditor]?.[
      activeLanguage
    ] || '';

  return (
    <Container
      maxWidth="xl"
      sx={{
        mt: 4,
        mb: 4
      }}
    >
      <Box
        display="flex"
        justifyContent="space-between"
        alignItems="center"
        gap={2}
        mb={3}
      >
        <Box>
          <Typography
            variant="h4"
            fontWeight="bold"
            color="primary.main"
          >
            Interactive Page Management
          </Typography>

          <Typography
            variant="body2"
            color="text.secondary"
          >
            HTML, CSS, and JavaScript run
            inside an isolated sandbox.
          </Typography>
        </Box>

        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openCreateDialog}
        >
          Add Interactive Page
        </Button>
      </Box>

      {loading ? (
        <Box
          display="flex"
          justifyContent="center"
          py={6}
        >
          <CircularProgress />
        </Box>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Slug</TableCell>
                <TableCell>Title</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Version</TableCell>
                <TableCell>Updated</TableCell>
                <TableCell align="right">
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {pages.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    align="center"
                  >
                    No interactive pages found.
                  </TableCell>
                </TableRow>
              )}

              {pages.map(page => (
                <TableRow key={page._id}>
                  <TableCell>
                    {page.slug}
                  </TableCell>

                  <TableCell>
                    {firstTitle(page)}
                  </TableCell>

                  <TableCell>
                    <Chip
                      size="small"
                      label={page.status}
                      color={
                        page.status
                          === 'published'
                          ? 'success'
                          : 'warning'
                      }
                    />
                  </TableCell>

                  <TableCell>
                    {page.version || 1}
                  </TableCell>

                  <TableCell>
                    {
                      page.updatedAt
                        ? new Date(
                            page.updatedAt
                          ).toLocaleDateString()
                        : 'N/A'
                    }
                  </TableCell>

                  <TableCell align="right">
                    <IconButton
                      title="Edit"
                      onClick={() =>
                        openEditDialog(page)
                      }
                    >
                      <EditIcon />
                    </IconButton>

                    {page.status === 'published'
                      ? (
                        <IconButton
                          title="Unpublish"
                          onClick={() =>
                            unpublishPage(page)
                          }
                        >
                          <UnpublishIcon />
                        </IconButton>
                      )
                      : (
                        <IconButton
                          title="Publish"
                          onClick={() =>
                            publishPage(page)
                          }
                        >
                          <PublishIcon />
                        </IconButton>
                      )}

                    <IconButton
                      title="Delete"
                      color="error"
                      onClick={() =>
                        deletePage(page)
                      }
                    >
                      <DeleteIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog
        open={openDialog}
        onClose={closeDialog}
        maxWidth="xl"
        fullWidth
      >
        <DialogTitle>
          {
            selectedPage
              ? 'Edit Interactive Page'
              : 'Add Interactive Page'
          }
        </DialogTitle>

        <DialogContent dividers>
          <Grid
            container
            spacing={2}
          >
            <Grid
              item
              xs={12}
              md={8}
            >
              <TextField
                fullWidth
                required
                label="Slug"
                inputProps={{
                  'aria-label': 'Slug'
                }}
                value={formData.slug}
                disabled={Boolean(selectedPage)}
                onChange={event =>
                  setFormData(previous => ({
                    ...previous,
                    slug:
                      event.target.value
                        .toLowerCase()
                        .replace(
                          /[^a-z0-9-]/g,
                          '-'
                        )
                        .replace(
                          /-+/g,
                          '-'
                        )
                  }))
                }
              />
            </Grid>

            <Grid
              item
              xs={12}
              md={4}
            >
              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(
                      formData.isActive
                    )}
                    onChange={event =>
                      setFormData(
                        previous => ({
                          ...previous,
                          isActive:
                            event.target.checked
                        })
                      )
                    }
                  />
                }
                label="Active"
              />
            </Grid>

            <Grid
              item
              xs={12}
              md={4}
            >
              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(
                      formData.showInHeader
                    )}
                    onChange={event =>
                      setFormData(
                        previous => ({
                          ...previous,
                          showInHeader:
                            event.target.checked
                        })
                      )
                    }
                  />
                }
                label="Show in header"
              />
            </Grid>

            <Grid
              item
              xs={12}
              md={4}
            >
              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(
                      formData.showInFooter
                    )}
                    onChange={event =>
                      setFormData(
                        previous => ({
                          ...previous,
                          showInFooter:
                            event.target.checked
                        })
                      )
                    }
                  />
                }
                label="Show in footer"
              />
            </Grid>

            <Grid
              item
              xs={12}
              md={4}
            >
              <TextField
                fullWidth
                type="number"
                label="Menu order"
                value={formData.menuOrder}
                inputProps={{
                  min: 0,
                  max: 10000,
                  step: 1
                }}
                onChange={event => {
                  const value =
                    event.target.value;

                  setFormData(
                    previous => ({
                      ...previous,
                      menuOrder:
                        value === ''
                          ? 0
                          : Number(value)
                    })
                  );
                }}
              />
            </Grid>

            <Grid item xs={12}>
              <Tabs
                value={activeLanguage}
                onChange={(
                  _event,
                  value
                ) => {
                  setActiveLanguage(value);
                  setPreview(null);
                }}
                variant="scrollable"
                allowScrollButtonsMobile
              >
                {LANGUAGES.map(item => (
                  <Tab
                    key={item.value}
                    value={item.value}
                    label={item.label}
                  />
                ))}
              </Tabs>
            </Grid>

            <Grid
              item
              xs={12}
              md={6}
            >
              <TextField
                fullWidth
                label={
                  `Title (${activeLanguage.toUpperCase()})`
                }
                value={
                  formData.title[
                    activeLanguage
                  ]
                }
                onChange={event =>
                  updateLocalized(
                    'title',
                    event.target.value
                  )
                }
              />
            </Grid>

            <Grid
              item
              xs={12}
              md={6}
            >
              <TextField
                fullWidth
                label={
                  `Description (${activeLanguage.toUpperCase()})`
                }
                value={
                  formData.description[
                    activeLanguage
                  ]
                }
                onChange={event =>
                  updateLocalized(
                    'description',
                    event.target.value
                  )
                }
              />
            </Grid>

            <Grid item xs={12}>
              <Paper
                variant="outlined"
                sx={{
                  p: 2
                }}
              >
                <Typography
                  variant="subtitle2"
                  gutterBottom
                >
                  Runtime permissions
                </Typography>

                <FormControlLabel
                  control={
                    <Checkbox
                      checked={Boolean(
                        formData.runtime
                          ?.allowScripts
                      )}
                      onChange={event =>
                        updateRuntime(
                          'allowScripts',
                          event.target.checked
                        )
                      }
                    />
                  }
                  label="Allow scripts"
                />

                <FormControlLabel
                  control={
                    <Checkbox
                      checked={Boolean(
                        formData.runtime
                          ?.allowForms
                      )}
                      onChange={event =>
                        updateRuntime(
                          'allowForms',
                          event.target.checked
                        )
                      }
                    />
                  }
                  label="Allow forms"
                />

                <FormControlLabel
                  control={
                    <Checkbox
                      checked={Boolean(
                        formData.runtime
                          ?.allowDownloads
                      )}
                      onChange={event =>
                        updateRuntime(
                          'allowDownloads',
                          event.target.checked
                        )
                      }
                    />
                  }
                  label="Allow downloads"
                />

                <Typography
                  variant="caption"
                  display="block"
                  color="text.secondary"
                >
                  Network access and same-origin
                  access always remain blocked.
                </Typography>
              </Paper>
            </Grid>

            <Grid item xs={12}>
              <Tabs
                value={activeEditor}
                onChange={(
                  _event,
                  value
                ) => {
                  setActiveEditor(value);

                  if (value !== 'preview') {
                    setPreview(null);
                  }
                }}
                variant="scrollable"
                allowScrollButtonsMobile
              >
                {EDITOR_TABS.map(tab => (
                  <Tab
                    key={tab}
                    value={tab}
                    label={
                      tab === 'javascript'
                        ? 'JavaScript'
                        : (
                          tab.charAt(0)
                            .toUpperCase()
                          + tab.slice(1)
                        )
                    }
                  />
                ))}
              </Tabs>
            </Grid>

            <Grid item xs={12}>
              {activeEditor === 'preview'
                ? (
                  preview ? (
                    <InteractivePreview
                      document={
                        preview.document
                      }
                      sandbox={
                        preview.sandbox
                      }
                    />
                  ) : (
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 4,
                        textAlign: 'center'
                      }}
                    >
                      <Typography
                        color="text.secondary"
                        mb={2}
                      >
                        Generate a backend-validated
                        isolated preview.
                      </Typography>

                      <Button
                        variant="outlined"
                        onClick={createPreview}
                        disabled={
                          previewLoading
                        }
                      >
                        {
                          previewLoading
                            ? 'Generating...'
                            : 'Generate Preview'
                        }
                      </Button>
                    </Paper>
                  )
                )
                : (
                  <InteractiveCodeEditor
                    language={activeEditor}
                    label={
                      `${
                        activeEditor
                          === 'javascript'
                          ? 'JavaScript'
                          : activeEditor
                            .toUpperCase()
                      } Source (${
                        activeLanguage
                          .toUpperCase()
                      })`
                    }
                    value={currentValue}
                    onChange={value =>
                      updateLocalized(
                        activeEditor,
                        value
                      )
                    }
                    minHeight="420px"
                  />
                )}
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions>
          <Button
            onClick={closeDialog}
            disabled={
              saving
              || previewLoading
            }
          >
            Cancel
          </Button>

          <Button
            onClick={createPreview}
            disabled={
              saving
              || previewLoading
            }
          >
            {
              previewLoading
                ? 'Generating Preview...'
                : 'Preview'
            }
          </Button>

          <Button
            variant="contained"
            onClick={savePage}
            disabled={
              saving
              || previewLoading
            }
          >
            {
              saving
                ? 'Saving...'
                : (
                  selectedPage
                    ? 'Update Draft'
                    : 'Save Draft'
                )
            }
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export {
  LANGUAGES,
  EDITOR_TABS,
  emptyForm,
  firstTitle,
  normalizePage
};

export default AdminInteractivePages;
