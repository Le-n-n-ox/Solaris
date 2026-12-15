'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useSolaris, type UseSolaris } from '@/lib/useSolaris';

const SolarisContext = createContext<UseSolaris | null>(null);

export function SolarisProvider({ children }: { children: ReactNode }) {
  const solaris = useSolaris();
  return <SolarisContext.Provider value={solaris}>{children}</SolarisContext.Provider>;
}

export function useSolarisContext(): UseSolaris {
  const solaris = useContext(SolarisContext);
  if (solaris === null) {
    throw new Error('useSolarisContext must be used within SolarisProvider');
  }
  return solaris;
}
