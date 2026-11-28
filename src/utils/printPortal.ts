import { useCallback, useEffect, useState } from 'react';

const PORTAL_ROOT_ID = 'jhf-print-portal-root';
const PRINTING_BODY_CLASS = 'jhf-printing-portal';

export function getOrCreatePrintPortalRoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById(PORTAL_ROOT_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = PORTAL_ROOT_ID;
    document.body.appendChild(root);
  }
  return root;
}

export function usePortalPrint() {
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(() =>
    getOrCreatePrintPortalRoot()
  );
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    setPortalRoot(getOrCreatePrintPortalRoot());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAfterPrint = () => {
      document.body.classList.remove(PRINTING_BODY_CLASS);
      setIsPrinting(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove(PRINTING_BODY_CLASS);
    };
  }, []);

  const triggerPrint = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const root = getOrCreatePrintPortalRoot();
    setPortalRoot(root);
    setIsPrinting(true);
    document.body.classList.add(PRINTING_BODY_CLASS);

    // Wait two animation frames so React renders the portal node cleanly before print snapshot
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          window.print();
        } finally {
          // Fallback cleanup for browsers where afterprint doesn't fire reliably
          setTimeout(() => {
            document.body.classList.remove(PRINTING_BODY_CLASS);
            setIsPrinting(false);
          }, 1200);
        }
      });
    });
  }, []);

  return { portalRoot, isPrinting, triggerPrint };
}
