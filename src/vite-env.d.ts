/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AI_PROVIDER?: 'mock' | 'http'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
