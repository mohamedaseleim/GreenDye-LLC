import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { act } from 'react';
import RouteTitle from '../components/RouteTitle';
import { DEFAULT_DESCRIPTION, SITE_NAME } from '../seo/pages.mjs';

let goTo;
const Navigator = () => {
  goTo = useNavigate();
  return null;
};

const setUpHead = () => {
  document.head.innerHTML = [
    '<meta name="description" content="" />',
    '<meta property="og:title" content="" />',
    '<meta property="og:description" content="" />',
    '<meta name="twitter:title" content="" />',
    '<meta name="twitter:description" content="" />',
  ].join('');
};

const head = () => ({
  title: document.title,
  description: document.head.querySelector('meta[name="description"]').getAttribute('content'),
  ogTitle: document.head.querySelector('meta[property="og:title"]').getAttribute('content'),
  canonical: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
  ogUrl: document.head.querySelector('meta[property="og:url"]')?.getAttribute('content') ?? null,
});

describe('RouteTitle', () => {
  beforeEach(setUpHead);

  it('updates the head tags on every navigation', () => {
    render(
      <MemoryRouter initialEntries={['/services']}>
        <RouteTitle />
        <Navigator />
        <Routes><Route path="*" element={null} /></Routes>
      </MemoryRouter>
    );

    expect(head()).toMatchObject({
      title: `Consulting services | ${SITE_NAME}`,
      canonical: 'https://consulting.greendye.org/services',
      ogUrl: 'https://consulting.greendye.org/services',
    });

    act(() => goTo('/contact'));
    expect(head()).toMatchObject({
      title: `Contact us | ${SITE_NAME}`,
      ogTitle: `Contact us | ${SITE_NAME}`,
      canonical: 'https://consulting.greendye.org/contact',
    });
    expect(head().description).toMatch(/^Contact GreenDye/);

    act(() => goTo('/'));
    expect(head()).toMatchObject({
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      canonical: 'https://consulting.greendye.org/',
    });

    act(() => goTo('/admin/pages'));
    expect(head()).toMatchObject({
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      canonical: null,
      ogUrl: null,
    });
  });
});
