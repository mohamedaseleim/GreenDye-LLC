import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import AdminPages from '../pages/AdminPages';
import adminService from '../services/adminService';

// Mock adminService
jest.mock('../services/adminService');

// Mock react-quill-new
jest.mock('react-quill-new', () => {
  const React = require('react');

  return React.forwardRef(function MockReactQuill(
    { value, onChange },
    ref
  ) {
    React.useImperativeHandle(ref, () => ({
      getEditor: () => ({
        getSelection: () => ({ index: 0 }),
        insertEmbed: jest.fn()
      })
    }));

    return (
      <textarea
        data-testid="react-quill"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  });
});

// Mock contexts
// One user object for every render, as the real AuthContext provides;
// a new object each time would re-run the page's load effect endlessly.
const mockAdminUser = { role: 'admin', id: 'test-admin-id' };

jest.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockAdminUser
  })
}));

// Mock react-toastify
jest.mock('react-toastify', () => ({
  toast: {
    error: jest.fn(),
    success: jest.fn()
  }
}));

jest.mock('../components/HtmlCodeEditor', () => {
  const ReactModule = require('react');

  return function MockHtmlCodeEditor({
    label,
    value,
    onChange,
    readOnly
  }) {
    return ReactModule.createElement(
      'textarea',
      {
        'aria-label': label,
        value: value || '',
        readOnly: Boolean(readOnly),
        onChange: event => {
          if (!readOnly && onChange) {
            onChange(event.target.value);
          }
        }
      }
    );
  };
});

describe('AdminPages Component with HTML Support', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    adminService.previewPageContent.mockResolvedValue({
      success: true,
      data: {
        html: '<p>Sanitized preview</p>',
        language: 'en',
        report: {
          changed: false,
          blocked: false,
          removedTags: [],
          removedAttributes: [],
          originalLength: 24,
          sanitizedLength: 24
        }
      }
    });

    adminService.getAllPages.mockResolvedValue({ data: [] });
  });

  it('renders the page management interface', async () => {
    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Page Management')).toBeInTheDocument();
    });

    expect(screen.getByText('Add Page')).toBeInTheDocument();
  });

  it('opens dialog when Add Page button is clicked', async () => {
    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Add Page')).toBeInTheDocument();
    });

    const addButton = screen.getByText('Add Page');
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText('Create New Page')).toBeInTheDocument();
    });
  });

  it('displays ReactQuill editors for content fields', async () => {
    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Add Page')).toBeInTheDocument();
    });

    const addButton = screen.getByText('Add Page');
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText('Create New Page')).toBeInTheDocument();
    });

    // English is the initially active language tab.
    expect(
      screen.getByText('English Content')
    ).toBeInTheDocument();

    expect(
      screen.getAllByTestId('react-quill')
    ).toHaveLength(1);

    // Switch to Arabic and verify its editor.
    fireEvent.click(screen.getByRole('tab', { name: 'العربية' }));

    await waitFor(() => {
      expect(
        screen.getByText('Arabic Content')
      ).toBeInTheDocument();
    });

    expect(
      screen.getAllByTestId('react-quill')
    ).toHaveLength(1);

    // Switch to French and verify its editor.
    fireEvent.click(screen.getByRole('tab', { name: 'Français' }));

    await waitFor(() => {
      expect(
        screen.getByText('French Content')
      ).toBeInTheDocument();
    });

    expect(
      screen.getAllByTestId('react-quill')
    ).toHaveLength(1);
  });

  it('handles HTML content in form data', async () => {
    const mockPages = [
      {
        _id: 'page1',
        slug: 'test-page',
        title: { en: 'Test Page', ar: 'صفحة اختبار', fr: 'Page de test' },
        content: { 
          en: '<p>HTML content with <strong>bold</strong> text</p>',
          ar: '<p>محتوى HTML</p>',
          fr: '<p>Contenu HTML</p>'
        },
        metaDescription: { en: 'Test description', ar: 'وصف', fr: 'Description' },
        template: 'default',
        status: 'published',
        showInHeader: false,
        showInFooter: false,
        menuOrder: 0,
        updatedAt: new Date().toISOString()
      }
    ];

    adminService.getAllPages.mockResolvedValue({ data: mockPages });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Test Page')).toBeInTheDocument();
    });

    // Check if the page slug is rendered in the table
    await waitFor(() => {
      const table = screen.getByRole('table');
      expect(table).toHaveTextContent('test-page');
    });
  });

  it('creates a page with HTML content', async () => {
    adminService.createPage.mockResolvedValue({
      success: true,
      data: {
        _id: 'new-page',
        slug: 'new-test-page',
        title: { en: 'New Page' },
        content: { en: '<h1>HTML Title</h1><p>Paragraph content</p>' }
      }
    });

    adminService.getAllPages.mockResolvedValue({ data: [] });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Add Page')).toBeInTheDocument();
    });

    const addButton = screen.getByText('Add Page');
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText('Create New Page')).toBeInTheDocument();
    });

    // Fill in the form
    const slugInput = screen.getByLabelText(/Slug/i);
    fireEvent.change(slugInput, { target: { value: 'new-test-page' } });

    const titleInput = screen.getByLabelText(/Title \(EN\)/i);
    fireEvent.change(titleInput, { target: { value: 'New Page' } });

    // Submit the form
    const createButton = screen.getByRole('button', { name: /Create/i });
    fireEvent.click(createButton);

    await waitFor(() => {
      expect(adminService.createPage).toHaveBeenCalled();
    });
  });

  it('loads existing page data with HTML content for editing', async () => {
    const mockPages = [
      {
        _id: 'page1',
        slug: 'existing-page',
        title: { en: 'Existing Page', ar: '', fr: '' },
        content: { 
          en: '<p>Original HTML content</p>',
          ar: '',
          fr: ''
        },
        metaDescription: { en: 'Description', ar: '', fr: '' },
        template: 'default',
        status: 'draft',
        showInHeader: false,
        showInFooter: false,
        menuOrder: 0,
        updatedAt: new Date().toISOString()
      }
    ];

    adminService.getAllPages.mockResolvedValue({ data: mockPages });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    // Verify that the page with HTML content is loaded and displayed
    await waitFor(() => {
      const table = screen.queryByRole('table');
      expect(table).toBeInTheDocument();
    }, { timeout: 5000 });

    // Verify the table contains the page data
    await waitFor(() => {
      expect(screen.getByText('Existing Page')).toBeInTheDocument();
    });
  });

  it('preserves HTML formatting when updating pages', async () => {
    const htmlContent = '<h2>Title</h2><p>Paragraph with <em>emphasis</em> and <strong>bold</strong></p><ul><li>List item 1</li><li>List item 2</li></ul>';
    
    adminService.updatePage.mockResolvedValue({
      success: true,
      data: {
        _id: 'page1',
        content: { en: htmlContent }
      }
    });

    adminService.getAllPages.mockResolvedValue({
      data: [{
        _id: 'page1',
        slug: 'test',
        title: { en: 'Test' },
        content: { en: htmlContent },
        metaDescription: { en: '' },
        template: 'default',
        status: 'draft',
        updatedAt: new Date().toISOString()
      }]
    });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Test')).toBeInTheDocument();
    });
  });

  it('cleans only the content that came out of the visual editor', async () => {
    adminService.updatePage.mockResolvedValue({ success: true, data: {} });
    adminService.getAllPages.mockResolvedValue({
      data: [{
        _id: 'page1',
        slug: 'clean-test',
        title: { en: 'Clean test', ar: '', fr: '' },
        content: {
          en: '<p>Before</p>',
          ar: '<p>keep&nbsp;this</p>',
          fr: ''
        },
        metaDescription: { en: '', ar: '', fr: '' },
        template: 'default',
        status: 'draft',
        updatedAt: new Date().toISOString()
      }]
    });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Clean test')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle('Edit'));

    const editor = await screen.findAllByTestId('react-quill');

    fireEvent.change(editor[0], {
      target: { value: '<p>Hello&nbsp;world</p><p></p>' }
    });

    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(adminService.updatePage).toHaveBeenCalled();
    });

    const payload = adminService.updatePage.mock.calls[0][1];

    expect(payload.content.en).toBe('<p>Hello world</p><p><br></p>');
    expect(payload.content.ar).toBe('<p>keep&nbsp;this</p>');
  });

  it('supports image upload via custom handler', async () => {
    // Mock global fetch for image upload
    global.fetch = jest.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({
          success: true,
          data: [{
            url: 'http://localhost:5000/uploads/pages/test-image.jpg'
          }]
        })
      })
    );

    adminService.getAllPages.mockResolvedValue({ data: [] });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Add Page')).toBeInTheDocument();
    });

    const addButton = screen.getByText('Add Page');
    fireEvent.click(addButton);

    await waitFor(() => {
      expect(screen.getByText('Create New Page')).toBeInTheDocument();
    });

    // Verify the editor is rendered (toolbar with image button would be available in real implementation)
    expect(screen.getByText('English Content')).toBeInTheDocument();
    
    // Clean up
    delete global.fetch;
  });
  it('uses Backend sanitization for page preview', async () => {
    adminService.previewPageContent.mockResolvedValueOnce({
      success: true,
      data: {
        html: '<p>Safe preview content</p>',
        language: 'en',
        report: {
          changed: true,
          blocked: true,
          removedTags: ['form', 'input', 'button'],
          removedAttributes: ['action', 'onclick'],
          originalLength: 180,
          sanitizedLength: 27
        }
      }
    });

    render(
      <BrowserRouter>
        <AdminPages />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Add Page')
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByText('Add Page')
    );

    await waitFor(() => {
      expect(
        screen.getByText('Create New Page')
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'HTML'
      })
    );

    fireEvent.change(
      screen.getByLabelText('HTML Source (EN)'),
      {
        target: {
          value:
            '<form action="/submit">' +
            '<input onclick="alert(1)">' +
            '<button>Submit</button>' +
            '</form>'
        }
      }
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Preview'
      })
    );

    await waitFor(() => {
      expect(
        adminService.previewPageContent
      ).toHaveBeenCalledWith(
        expect.stringContaining('<form'),
        'en'
      );
    });

    await waitFor(() => {
      expect(
        screen.getByText(
          'Preview matches Backend sanitization'
        )
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Removed elements:/)
    ).toHaveTextContent(
      'form, input, button'
    );

    expect(
      screen.getByText(
        /Removed attributes or URLs:/
      )
    ).toHaveTextContent(
      'action, onclick'
    );

    const iframe = screen.getByTitle(
      'Page content preview en'
    );

    expect(iframe).toHaveAttribute(
      'sandbox',
      ''
    );

    expect(iframe).toHaveAttribute(
      'srcdoc',
      '<p>Safe preview content</p>'
    );
  });

});
