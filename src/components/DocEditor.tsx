'use client';

// Tynd indpakning af SuperDoc. Resten af appen kender kun open/setFields/exportDocx,
// så editoren kan udskiftes uden at røre andre filer.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type DocEditorApi = {
  setFields: (values: Record<string, string>) => Promise<void>;
  exportDocx: () => Promise<Blob>;
};

type Props = { source: Blob; fileName: string; userName: string; onReady: () => void; onChange: () => void; onError: (msg: string) => void };

/* eslint-disable @typescript-eslint/no-explicit-any */
let loader: Promise<any> | null = null;
function loadSuperDoc(): Promise<any> {
  const w = window as any;
  if (w.SuperDoc) return Promise.resolve(w.SuperDoc);
  loader ??= new Promise((resolve, reject) => {
    w.SUPERDOC_ENGINE_CDN_BASE_URL = new URL('/vendor/engine', location.href).href;
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/vendor/superdoc/superdoc.min.css';
    document.head.appendChild(css);
    const s = document.createElement('script');
    s.src = '/vendor/superdoc/superdoc.min.js';
    s.onload = () => resolve(w.SuperDoc);
    s.onerror = () => { loader = null; reject(new Error('Editoren kunne ikke indlæses')); };
    document.head.appendChild(s);
  });
  return loader;
}

export const DocEditor = forwardRef<DocEditorApi, Props>(function DocEditor({ source, fileName, userName, onReady, onChange, onError }, ref) {
  const toolbar = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const sd = useRef<any>(null);
  const cb = useRef({ onReady, onChange, onError });
  cb.current = { onReady, onChange, onError };

  useImperativeHandle(ref, () => ({
    async setFields(values) {
      const doc = sd.current?.activeEditor?.doc;
      if (!doc) return;
      for (const [tag, value] of Object.entries(values)) {
        const found = await doc.contentControls.selectByTag({ tag });
        for (const item of found.items ?? []) {
          if (item.controlType === 'text') await doc.contentControls.text.setValue({ target: item.target, value });
        }
      }
    },
    exportDocx: () => sd.current.export({ exportType: ['docx'], triggerDownload: false }),
  }), []);

  useEffect(() => {
    let dead = false;
    loadSuperDoc().then((SuperDoc) => {
      if (dead || !editor.current || !toolbar.current) return;
      sd.current = new SuperDoc({
        selector: editor.current,
        document: new File([source], fileName, { type: source.type }),
        documentMode: 'editing',
        user: { name: userName },
        ui: { toolbar: { container: toolbar.current }, search: true },
        telemetry: { enabled: false },
        onReady: () => cb.current.onReady(),
        onEditorUpdate: () => cb.current.onChange(),
        onException: () => cb.current.onError('Der opstod en fejl i editoren. Gem dit arbejde og genindlæs siden.'),
      });
    }).catch((e) => cb.current.onError(e.message));
    return () => { dead = true; try { sd.current?.destroy(); } catch { /* allerede lukket */ } sd.current = null; };
  }, [source, fileName, userName]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%', background: 'var(--desk)' }}>
      <div ref={toolbar} style={{ flex: 'none', overflowX: 'auto', background: 'var(--panel)', borderBottom: '1px solid var(--line)' }} />
      <div ref={editor} style={{ flex: 1, minHeight: 0, overflow: 'auto' }} />
    </div>
  );
});
