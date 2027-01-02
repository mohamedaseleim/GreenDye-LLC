import { reportError } from '../services/errorReporter';
import apiClient from '../services/apiClient';
import { isAdministrator } from '../utils/roles';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box,
  Container,
  Paper,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Grid,
  Chip,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  CircularProgress,
  Checkbox,
  FormControlLabel,
  Tabs,
  Tab,
  ToggleButton,
  ToggleButtonGroup
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Publish as PublishIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { cleanQuillHtml } from '../utils/quillHtml';
import adminService from '../services/adminService';
import HtmlCodeEditor from '../components/HtmlCodeEditor';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { formatDate } from '../utils/dateFormat';

// Cleans only the languages whose HTML came out of the visual editor, so
// content written in HTML mode (or never opened) is saved exactly as typed.
const cleanContent = (content = {}, languages = []) => {
  const next = { ...content };

  languages.forEach((language) => {
    next[language] = cleanQuillHtml(next[language]);
  });

  return next;
};

// Define formats outside component to prevent re-creation on every render

const QUILL_FORMATS = [
  'header',
  'bold', 'italic', 'underline', 'strike',
  // Quill 2 stores both list kinds under 'list'; there is no 'bullet' format.
  'list', 'indent',
  'align',
  'link', 'image', 'video',
  'color', 'background',
  'blockquote', 'code-block'
];

const QUILL_UNSUPPORTED_TAGS = [
  'form',
  'label',
  'input',
  'textarea',
  'select',
  'option',
  'button',
  'fieldset',
  'legend',
  'iframe',
  'object',
  'embed',
  'details',
  'summary'
];

const getUnsupportedVisualTags = (html) => {
  if (!html || typeof html !== 'string') {
    return [];
  }

  const parsedDocument = new DOMParser().parseFromString(
    html,
    'text/html'
  );

  return QUILL_UNSUPPORTED_TAGS.filter((tag) =>
    parsedDocument.body.querySelector(tag)
  );
};

const getPublishBlockingTags = (html) =>
  getUnsupportedVisualTags(html);

const AdminPages = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openDialog, setOpenDialog] = useState(false);
  const [selectedPage, setSelectedPage] = useState(null);
  const [activeLanguage, setActiveLanguage] = useState('en');
  const [editorMode, setEditorMode] = useState('visual');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewReport, setPreviewReport] = useState(null);
  const [formData, setFormData] = useState({
    slug: '',
    title: { en: '', ar: '', fr: '' },
    content: { en: '', ar: '', fr: '' },
    metaDescription: { en: '', ar: '', fr: '' },
    template: 'default',
    status: 'draft',
    showInHeader: false,
    showInFooter: false,
    menuOrder: 0
  });

  // Languages whose content was last produced by the Quill editor.
  const visualContentRef = React.useRef(new Set());

  // Quill editor refs
  const quillRefEn = React.useRef(null);
  const quillRefAr = React.useRef(null);
  const quillRefFr = React.useRef(null);

  useEffect(() => {
    if (!isAdministrator(user)) {
      navigate('/');
      return;
    }
    fetchPages();
  }, [user, navigate]);

  const fetchPages = async () => {
    try {
      setLoading(true);
      const response = await adminService.getAllPages();
      setPages(response.data || []);
    } catch (error) {
      toast.error('Failed to fetch pages');
      reportError('frontend.error', error);
    } finally {
      setLoading(false);
    }
  };

  // Image upload handler factory
  const createImageHandler = useCallback((quillRef) => {
    return () => {
      const input = document.createElement('input');
      input.setAttribute('type', 'file');
      input.setAttribute('accept', 'image/*');
      input.click();

      input.onchange = async () => {
        const file = input.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('category', 'page');
        formData.append('files', file);

        try {
          const response = await apiClient.post('/admin/cms/media/upload', formData);
          const data = response.data;
          
          if (data.success && data.data && data.data.length > 0) {
            const imageUrl = data.data[0].url;
            const quill = quillRef.current?.getEditor();
            if (quill) {
              const range = quill.getSelection(true);
              quill.insertEmbed(range?.index || 0, 'image', imageUrl);
            }
            toast.success('Image uploaded successfully');
          } else {
            toast.error('Failed to upload image');
          }
        } catch (error) {
          reportError('frontend.error', error);
          toast.error('Failed to upload image');
        }
      };
    };
  }, []);

  // Memoize modules for each language to prevent re-renders
  const modulesEn = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
        [{ 'indent': '-1'}, { 'indent': '+1' }],
        [{ 'align': [] }],
        ['link', 'image', 'video'],
        [{ 'color': [] }, { 'background': [] }],
        ['blockquote', 'code-block'],
        ['clean']
      ],
      handlers: {
        image: createImageHandler(quillRefEn)
      }
    }
  }), [createImageHandler]);

  const modulesAr = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
        [{ 'indent': '-1'}, { 'indent': '+1' }],
        [{ 'align': [] }],
        ['link', 'image', 'video'],
        [{ 'color': [] }, { 'background': [] }],
        ['blockquote', 'code-block'],
        ['clean']
      ],
      handlers: {
        image: createImageHandler(quillRefAr)
      }
    }
  }), [createImageHandler]);

  const modulesFr = useMemo(() => ({
    toolbar: {
      container: [
        [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
        [{ 'indent': '-1'}, { 'indent': '+1' }],
        [{ 'align': [] }],
        ['link', 'image', 'video'],
        [{ 'color': [] }, { 'background': [] }],
        ['blockquote', 'code-block'],
        ['clean']
      ],
      handlers: {
        image: createImageHandler(quillRefFr)
      }
    }
  }), [createImageHandler]);

  const handleOpenDialog = (page = null) => {
    visualContentRef.current = new Set();

    if (page) {
      setSelectedPage(page);
      setFormData({
        slug: page.slug || '',
        title: page.title || { en: '', ar: '', fr: '' },
        // Ensure content is initialized properly, handling potential missing keys
        content: { 
          en: page.content?.en || '', 
          ar: page.content?.ar || '', 
          fr: page.content?.fr || '' 
        },
        metaDescription: page.metaDescription || { en: '', ar: '', fr: '' },
        template: page.template || 'default',
        status: page.status || 'draft',
        showInHeader: page.showInHeader || false,
        showInFooter: page.showInFooter || false,
        menuOrder: page.menuOrder || 0
      });
    } else {
      setSelectedPage(null);
      setFormData({
        slug: '',
        title: { en: '', ar: '', fr: '' },
        content: { en: '', ar: '', fr: '' },
        metaDescription: { en: '', ar: '', fr: '' },
        template: 'default',
        status: 'draft',
        showInHeader: false,
        showInFooter: false,
        menuOrder: 0
      });
    }
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setSelectedPage(null);
  };

  const handlePreview = async () => {
    try {
      setPreviewLoading(true);
      setPreviewReport(null);

      const rawHtml = formData.content?.[activeLanguage] || '';
      const html = visualContentRef.current.has(activeLanguage)
        ? cleanQuillHtml(rawHtml)
        : rawHtml;

      const response =
        await adminService.previewPageContent(
          html,
          activeLanguage
        );

      const previewData = response?.data || {};

      setPreviewHtml(previewData.html || '');
      setPreviewReport(previewData.report || null);
      setPreviewOpen(true);
    } catch (error) {
      reportError('frontend.error', error);

      toast.error(
        error?.response?.data?.message ||
        'Failed to create an accurate page preview'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleEditorModeChange = (nextMode) => {
    if (!nextMode || nextMode === editorMode) {
      return;
    }

    if (nextMode === 'visual') {
      const currentHtml =
        formData.content?.[activeLanguage] || '';

      const unsupportedTags =
        getUnsupportedVisualTags(currentHtml);

      if (unsupportedTags.length > 0) {
        toast.warning(
          `Visual mode cannot preserve these HTML elements: ${
            unsupportedTags.join(', ')
          }. Continue editing in HTML mode or use Preview.`
        );
        return;
      }
    }

    if (nextMode === 'html') {
      // Show clean HTML (no &nbsp; between words) in the source editor.
      const languages = [...visualContentRef.current];
      visualContentRef.current = new Set();

      setFormData(prev => ({
        ...prev,
        content: cleanContent(prev.content, languages)
      }));
    }

    setEditorMode(nextMode);
  };

  const handleInputChange = (field, value, lang = null) => {
    if (lang) {
      setFormData(prev => ({
        ...prev,
        [field]: {
          ...prev[field],
          [lang]: value
        }
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value
      }));
    }
  };

  const handleSubmit = async () => {
    const blockingTagsByLanguage = {};

    ['en', 'ar', 'fr'].forEach((language) => {
      const html = formData.content?.[language] || '';
      const blockingTags = getPublishBlockingTags(html);

      if (blockingTags.length > 0) {
        blockingTagsByLanguage[language] = blockingTags;
      }
    });

    const affectedLanguages =
      Object.keys(blockingTagsByLanguage);

    if (affectedLanguages.length > 0) {
      const details = affectedLanguages
        .map((language) => (
          `${language.toUpperCase()}: ${
            blockingTagsByLanguage[language].join(', ')
          }`
        ))
        .join(' | ');

      toast.error(
        `The page was not saved to prevent HTML content loss. ` +
        `Unsupported elements: ${details}. ` +
        `Use a trusted GreenDye component for interactive forms.`
      );

      return;
    }

    // The visual editor (Quill 2) is not fed the cleaned HTML while typing,
    // because that makes it rewrite the content in a loop; clean it here.
    const payload = {
      ...formData,
      content: cleanContent(
        formData.content,
        [...visualContentRef.current]
      )
    };

    try {
      if (selectedPage) {
        await adminService.updatePage(selectedPage._id, payload);
        toast.success('Page updated successfully');
      } else {
        await adminService.createPage(payload);
        toast.success('Page created successfully');
      }
      handleCloseDialog();
      fetchPages();
    } catch (error) {
      toast.error('Failed to save page');
      reportError('frontend.error', error);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this page?')) {
      return;
    }

    try {
      await adminService.deletePage(id);
      toast.success('Page deleted successfully');
      fetchPages();
    } catch (error) {
      toast.error('Failed to delete page');
      reportError('frontend.error', error);
    }
  };

  const handlePublish = async (id) => {
    try {
      await adminService.publishPage(id);
      toast.success('Page published successfully');
      fetchPages();
    } catch (error) {
      toast.error('Failed to publish page');
      reportError('frontend.error', error);
    }
  };

  return (
    <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
          Page Management
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => handleOpenDialog()}
        >
          Add Page
        </Button>
      </Box>

      {loading ? (
        <Box display="flex" justifyContent="center" py={5}>
          <CircularProgress />
        </Box>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Slug</TableCell>
                <TableCell>Title (EN)</TableCell>
                <TableCell>Template</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Updated</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pages.map((page) => (
                <TableRow key={page._id}>
                  <TableCell>{page.slug}</TableCell>
                  <TableCell>{page.title?.en || 'N/A'}</TableCell>
                  <TableCell>{page.template}</TableCell>
                  <TableCell>
                    <Chip
                      label={page.status}
                      color={
                        page.status === 'published' ? 'success' :
                        page.status === 'draft' ? 'warning' : 'default'
                      }
                      size="small"
                    />
                  </TableCell>
                  <TableCell>
                    {formatDate(page.updatedAt)}
                  </TableCell>
                  <TableCell align="right">
                    <IconButton
                      size="small"
                      onClick={() => handleOpenDialog(page)}
                      title="Edit"
                    >
                      <EditIcon />
                    </IconButton>
                    {page.status !== 'published' && (
                      <IconButton
                        size="small"
                        onClick={() => handlePublish(page._id)}
                        title="Publish"
                      >
                        <PublishIcon />
                      </IconButton>
                    )}
                    <IconButton
                      size="small"
                      onClick={() => handleDelete(page._id)}
                      title="Delete"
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

      {/* Page Editor Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="lg" fullWidth>
        <DialogTitle>
          {selectedPage ? 'Edit Page' : 'Create New Page'}
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Slug"
                value={formData.slug}
                onChange={(e) => handleInputChange('slug', e.target.value)}
                placeholder="about-us"
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <FormControl fullWidth>
                <InputLabel>Template</InputLabel>
                <Select
                  value={formData.template}
                  onChange={(e) => handleInputChange('template', e.target.value)}
                  label="Template"
                >
                  <MenuItem value="default">Default</MenuItem>
                  <MenuItem value="hero">Hero</MenuItem>
                  <MenuItem value="about">About</MenuItem>
                  <MenuItem value="contact">Contact</MenuItem>
                  <MenuItem value="faq">FAQ</MenuItem>
                  <MenuItem value="terms">Terms</MenuItem>
                  <MenuItem value="privacy">Privacy</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={3}>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => handleInputChange('status', e.target.value)}
                  label="Status"
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="published">Published</MenuItem>
                  <MenuItem value="archived">Archived</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Navigation Settings */}
            <Grid item xs={12}>
              <Typography variant="subtitle1" gutterBottom sx={{ mt: 2 }}>
                Navigation Settings
              </Typography>
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.showInHeader}
                    onChange={(e) => handleInputChange('showInHeader', e.target.checked)}
                  />
                }
                label="Show in Header Navigation"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.showInFooter}
                    onChange={(e) => handleInputChange('showInFooter', e.target.checked)}
                  />
                }
                label="Show in Footer Navigation"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                type="number"
                label="Menu Order"
                value={formData.menuOrder}
                onChange={(e) => handleInputChange('menuOrder', Math.max(0, parseInt(e.target.value, 10) || 0))}
                helperText="Lower numbers appear first"
                inputProps={{ min: 0 }}
              />
            </Grid>


            <Grid item xs={12}>
              <Tabs
                value={activeLanguage}
                onChange={(event, value) => setActiveLanguage(value)}
                variant="fullWidth"
                sx={{ mb: 2 }}
              >
                <Tab value="en" label="English" />
                <Tab value="ar" label="العربية" />
                <Tab value="fr" label="Français" />
              </Tabs>
            </Grid>

            <Grid item xs={12}>
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  mb: 2
                }}
              >
                <Typography variant="subtitle1">
                  {activeLanguage === 'en'
                    ? 'English Content'
                    : activeLanguage === 'ar'
                      ? 'Arabic Content'
                      : 'French Content'}
                </Typography>

                <ToggleButtonGroup
                  value={editorMode}
                  exclusive
                  size="small"
                  onChange={(event, value) => {
                    handleEditorModeChange(value);
                  }}
                >
                  <ToggleButton value="visual">
                    Visual
                  </ToggleButton>

                  <ToggleButton value="html">
                    HTML
                  </ToggleButton>
                </ToggleButtonGroup>

                <Button
                  size="small"
                  variant="outlined"
                  onClick={handlePreview}
                  disabled={previewLoading}
                  sx={{ ml: 1 }}
                >
                  {previewLoading
                    ? 'Preparing Preview...'
                    : 'Preview'}
                </Button>
              </Box>
            </Grid>

            {activeLanguage === 'en' && (
              <>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Title (EN)"
                    value={formData.title.en}
                    onChange={(e) =>
                      handleInputChange(
                        'title',
                        e.target.value,
                        'en'
                      )
                    }
                  />
                </Grid>

                <Grid item xs={12}>
                  {editorMode === 'visual' ? (
                    <ReactQuill
                      ref={quillRefEn}
                      theme="snow"
                      value={formData.content.en}
                      onChange={(value) => {
                        visualContentRef.current.add('en');
                        handleInputChange('content', value, 'en');
                      }}
                      modules={modulesEn}
                      formats={QUILL_FORMATS}
                    />
                  ) : (
                    <HtmlCodeEditor
                      label="HTML Source (EN)"
                      value={formData.content.en}
                      onChange={(value) =>
                        handleInputChange(
                          'content',
                          value,
                          'en'
                        )
                      }
                      language="en"
                      fileName={formData.slug || 'page-draft'}
                      minHeight="360px"
                      helperText={
                        'Advanced HTML is preserved in source mode. ' +
                        'Preview uses Backend sanitization.'
                      }
                    />
                  )}
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Meta Description (EN)"
                    value={formData.metaDescription.en}
                    onChange={(e) =>
                      handleInputChange(
                        'metaDescription',
                        e.target.value,
                        'en'
                      )
                    }
                  />
                </Grid>
              </>
            )}

            {activeLanguage === 'ar' && (
              <>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Title (AR)"
                    value={formData.title.ar}
                    onChange={(e) =>
                      handleInputChange(
                        'title',
                        e.target.value,
                        'ar'
                      )
                    }
                    inputProps={{ dir: 'rtl' }}
                  />
                </Grid>

                <Grid item xs={12}>
                  {editorMode === 'visual' ? (
                    <Box dir="rtl">
                      <ReactQuill
                        ref={quillRefAr}
                        theme="snow"
                        value={formData.content.ar}
                        onChange={(value) => {
                        visualContentRef.current.add('ar');
                        handleInputChange('content', value, 'ar');
                      }}
                        modules={modulesAr}
                        formats={QUILL_FORMATS}
                      />
                    </Box>
                  ) : (
                    <HtmlCodeEditor
                      label="HTML Source (AR)"
                      value={formData.content.ar}
                      onChange={(value) =>
                        handleInputChange(
                          'content',
                          value,
                          'ar'
                        )
                      }
                      language="ar"
                      fileName={formData.slug || 'page-draft'}
                      minHeight="360px"
                      helperText={
                        'Arabic content is supported while HTML code ' +
                        'remains left-to-right for reliable editing.'
                      }
                    />
                  )}
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Meta Description (AR)"
                    value={formData.metaDescription.ar}
                    onChange={(e) =>
                      handleInputChange(
                        'metaDescription',
                        e.target.value,
                        'ar'
                      )
                    }
                    inputProps={{ dir: 'rtl' }}
                  />
                </Grid>
              </>
            )}

            {activeLanguage === 'fr' && (
              <>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Title (FR)"
                    value={formData.title.fr}
                    onChange={(e) =>
                      handleInputChange(
                        'title',
                        e.target.value,
                        'fr'
                      )
                    }
                  />
                </Grid>

                <Grid item xs={12}>
                  {editorMode === 'visual' ? (
                    <ReactQuill
                      ref={quillRefFr}
                      theme="snow"
                      value={formData.content.fr}
                      onChange={(value) => {
                        visualContentRef.current.add('fr');
                        handleInputChange('content', value, 'fr');
                      }}
                      modules={modulesFr}
                      formats={QUILL_FORMATS}
                    />
                  ) : (
                    <HtmlCodeEditor
                      label="HTML Source (FR)"
                      value={formData.content.fr}
                      onChange={(value) =>
                        handleInputChange(
                          'content',
                          value,
                          'fr'
                        )
                      }
                      language="fr"
                      fileName={formData.slug || 'page-draft'}
                      minHeight="360px"
                      helperText={
                        'Advanced HTML is preserved in source mode. ' +
                        'Preview uses Backend sanitization.'
                      }
                    />
                  )}
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Meta Description (FR)"
                    value={formData.metaDescription.fr}
                    onChange={(e) =>
                      handleInputChange(
                        'metaDescription',
                        e.target.value,
                        'fr'
                      )
                    }
                  />
                </Grid>
              </>
            )}

          </Grid>
</DialogContent>

        <Dialog
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          maxWidth="lg"
          fullWidth
        >
          <DialogTitle>
            Content Preview — {activeLanguage.toUpperCase()}
          </DialogTitle>

          <DialogContent dividers>
            {previewReport && (
              <Box
                sx={{
                  mb: 2,
                  p: 2,
                  border: '1px solid',
                  borderColor: previewReport.blocked
                    ? 'warning.main'
                    : 'success.main',
                  borderRadius: 1,
                  backgroundColor: previewReport.blocked
                    ? 'warning.light'
                    : 'success.light'
                }}
              >
                <Typography
                  variant="subtitle2"
                  sx={{ fontWeight: 'bold' }}
                >
                  Preview matches Backend sanitization
                </Typography>

                <Typography variant="body2">
                  {previewReport.changed
                    ? 'The HTML source was adjusted before preview.'
                    : 'No sanitization changes were required.'}
                </Typography>

                {previewReport.removedTags?.length > 0 && (
                  <Typography
                    variant="body2"
                    sx={{ mt: 1 }}
                  >
                    Removed elements: {
                      previewReport.removedTags.join(', ')
                    }
                  </Typography>
                )}

                {previewReport.removedAttributes?.length > 0 && (
                  <Typography
                    variant="body2"
                    sx={{ mt: 1 }}
                  >
                    Removed attributes or URLs: {
                      previewReport.removedAttributes.join(', ')
                    }
                  </Typography>
                )}

                <Typography
                  variant="caption"
                  display="block"
                  sx={{ mt: 1 }}
                >
                  Original length: {
                    previewReport.originalLength ?? 0
                  } characters. Published preview length: {
                    previewReport.sanitizedLength ?? 0
                  } characters.
                </Typography>
              </Box>
            )}

            <Box
              component="iframe"
              title={`Page content preview ${activeLanguage}`}
              sandbox=""
              srcDoc={previewHtml}
              sx={{
                display: 'block',
                width: '100%',
                minHeight: {
                  xs: '60vh',
                  md: '70vh'
                },
                border: 0,
                backgroundColor: '#fff'
              }}
            />
          </DialogContent>

          <DialogActions>
            <Button onClick={() => setPreviewOpen(false)}>
              Close Preview
            </Button>
          </DialogActions>
        </Dialog>

        <DialogActions>
          <Button onClick={handleCloseDialog}>Cancel</Button>
          <Button onClick={handleSubmit} variant="contained">
            {selectedPage ? 'Update' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default AdminPages;
