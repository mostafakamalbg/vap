import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { isPlatformPortalHost } from './utils/domains.js'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('The application root element is missing.')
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
