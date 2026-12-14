/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public address of the API, e.g. https://licenses-api.raione.net. Empty in development (Vite proxy). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
