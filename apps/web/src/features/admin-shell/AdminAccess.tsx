'use client';

import { createContext, useContext } from 'react';

export interface AdminAccessValue {
  userId: string;
  roles: string[];
}

export const AdminAccessContext = createContext<AdminAccessValue>({ userId: '', roles: [] });

export function useAdminAccess(): AdminAccessValue {
  return useContext(AdminAccessContext);
}
