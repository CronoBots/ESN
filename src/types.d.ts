declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  export * from 'pdfjs-dist';
}
declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  export * from 'pdfjs-dist';
}
declare module 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}

/** Clé du club injectée au déploiement pendant la transition (téléphones déjà installés) ; absente sinon. */
interface ImportMetaEnv {
  readonly VITE_CLUB_KEY?: string;
}
