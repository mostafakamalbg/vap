import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { isFosolSurokkhaHost, isPlatformPortalHost } from './utils/domains.js'
import { applyDocumentBranding, getInitialDocumentBranding } from './utils/documentBranding.js'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('The application root element is missing.')
applyDocumentBranding(getInitialDocumentBranding(window.location.hostname))
if (isFosolSurokkhaHost()) {
  if (window.location.pathname !== '/fosol-surokkha/'
    && !window.location.pathname.startsWith('/fosol-surokkha/')) {
    window.location.replace('/fosol-surokkha/')
  }
}
if (isPlatformPortalHost()) {
  rootElement.setAttribute('translate', 'no')
  rootElement.classList.add('notranslate')
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
