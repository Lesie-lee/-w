import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './styles-calm.css'
import { WelcomeGate } from './components/WelcomeGate'
import { BreathingLanding } from './components/BreathingLanding'
import { CalmMotionHost } from './components/CalmMotionHost'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WelcomeGate>
      <CalmMotionHost />
      <BreathingLanding />
      <App />
    </WelcomeGate>
  </StrictMode>,
)
