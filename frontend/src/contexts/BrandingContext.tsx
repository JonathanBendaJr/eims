import React, { createContext, useContext, useEffect, useState } from 'react';
import { publicApi } from '../lib/api';

interface Branding {
  appTitle: string;
  logoUrl: string;
}

const DEFAULT: Branding = { appTitle: 'LRA-EIMS', logoUrl: '' };

const BrandingContext = createContext<Branding>(DEFAULT);

function setFavicon(href: string) {
  let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = href;
}

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const [branding, setBranding] = useState<Branding>(DEFAULT);

  useEffect(() => {
    publicApi.get('/branding').then((res) => {
      const d = res.data?.data;
      if (d) {
        const b: Branding = {
          appTitle: d.appTitle || DEFAULT.appTitle,
          logoUrl:  d.logoUrl  || '',
        };
        setBranding(b);
        document.title = b.appTitle;
        if (b.logoUrl) setFavicon(b.logoUrl);
      }
    }).catch(() => {
      document.title = DEFAULT.appTitle;
    });
  }, []);

  return (
    <BrandingContext.Provider value={branding}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  return useContext(BrandingContext);
}
