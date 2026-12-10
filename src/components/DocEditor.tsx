'use client';

// Tynd indpakning af ONLYOFFICE Docs. Resten af appen kender kun exportDocx,
// så editoren kan udskiftes uden at røre andre filer.
import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from 'react';

export type DocEditorApi = {
  exportDocx: () => Promise<Blob>;
};

type Props = { source: Blob; fileName: string; userName: string; onReady: () => void; onChange: () => void; onError: (msg: string) => void };

/* eslint-disable @typescript-eslint/no-explicit-any */
let loader: Promise<any> | null = null;
function loadApi(serverUrl: string): Promise<any> {
  const w = window as any;
  if (w.DocsAPI) return Promise.resolve(w.DocsAPI);
  loader ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${serverUrl}/web-apps/apps/api/documents/api.js`;
    s.onload = () => resolve(w.DocsAPI);
    s.onerror = () => { loader = null; reject(new Error('Editoren kunne ikke indlæses. Er ONLYOFFICE-serveren oppe?')); };
    document.head.appendChild(s);
  });
  return loader;
}

export const DocEditor = forwardRef<DocEditorApi, Props>(function DocEditor({ source, fileName, onReady, onChange, onError }, ref) {
  const id = `onlyoffice-${useId().replace(/:/g, '')}`;
  const ed = useRef<any>(null);
  const venter = useRef<{ resolve: (b: Blob) => void; reject: (e: Error) => void } | null>(null);
  const cb = useRef({ onReady, onChange, onError });
  cb.current = { onReady, onChange, onError };

  useImperativeHandle(ref, () => ({
    // downloadAs beder serveren om den aktuelle DOCX; adressen kommer tilbage i onDownloadAs.
    exportDocx: () => new Promise<Blob>((resolve, reject) => {
      venter.current = { resolve, reject };
      ed.current.downloadAs('docx');
    }),
  }), []);

  useEffect(() => {
    let dead = false;
    (async () => {
      const r = await fetch('/api/onlyoffice', { method: 'POST', body: source, headers: { 'x-filnavn': encodeURIComponent(fileName) } });
      if (!r.ok) throw new Error('Dokumentet kunne ikke gøres klar til editoren.');
      const { serverUrl, config } = await r.json();
      const DocsAPI = await loadApi(serverUrl);
      if (dead) return;
      ed.current = new DocsAPI.DocEditor(id, {
        ...config,
        type: 'desktop', width: '100%', height: '100%',
        events: {
          onDocumentReady: () => cb.current.onReady(),
          onDocumentStateChange: (e: any) => { if (e.data) cb.current.onChange(); },
          onDownloadAs: async (e: any) => {
            const v = venter.current; venter.current = null;
            if (!v) return;
            const res = await fetch('/api/onlyoffice/hent', { method: 'POST', body: JSON.stringify({ url: e.data.url }) });
            if (res.ok) v.resolve(await res.blob()); else v.reject(new Error('Dokumentet kunne ikke hentes fra editoren.'));
          },
          onError: () => cb.current.onError('Der opstod en fejl i editoren. Gem dit arbejde og genindlæs siden.'),
        },
      });
    })().catch((e) => cb.current.onError(e.message));
    return () => { dead = true; try { ed.current?.destroyEditor(); } catch { /* allerede lukket */ } ed.current = null; };
  }, [source, fileName, id]);

  return (
    <div style={{ minHeight: 0, height: '100%', background: 'var(--desk)' }}>
      <div id={id} />
    </div>
  );
});
