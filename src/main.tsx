import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './styles-calm.css'
import { WelcomeGate } from './components/WelcomeGate'
import { BreathingLanding } from './components/BreathingLanding'
import { CalmMotionHost } from './components/CalmMotionHost'
import { CloudSyncHost } from './components/CloudSyncHost'
import { I18nProvider } from './lib/i18n'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <WelcomeGate>
        <CalmMotionHost />
        <CloudSyncHost />
        <BreathingLanding />
        <App />
      </WelcomeGate>
    </I18nProvider>
  </StrictMode>,
)
