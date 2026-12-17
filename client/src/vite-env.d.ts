/// <reference types="vite/client" />
interface ImportMetaEnv { readonly VITE_API_BASE_URL?: string; readonly VITE_CKB_RPC_URL?: string; }
interface ImportMeta { readonly env: ImportMetaEnv; }
