import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { App } from './App';
import { SettingsProvider } from './contexts/SettingsContext';
import { ConfigProvider } from './contexts/ConfigContext';
import { AuthProvider } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import './styles/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('The application root element is missing from index.html.');
}

createRoot(rootElement).render(
  <StrictMode>
    <SettingsProvider>
      <ConfigProvider>
        <AuthProvider>
          <DataProvider>
            <BrowserRouter>
              <App />
              <Toaster
                position="top-center"
                richColors
                closeButton
                toastOptions={{ duration: 5000 }}
              />
            </BrowserRouter>
          </DataProvider>
        </AuthProvider>
      </ConfigProvider>
    </SettingsProvider>
  </StrictMode>,
);

// The service worker has no caching role in this version. It exists to receive
// Web Push notifications and focus the app when a notification is clicked.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      // This is not fatal: in-page reminders and the rest of the app still work.
      console.warn('Svasthya service worker registration failed.', error);
    });
  });
}
