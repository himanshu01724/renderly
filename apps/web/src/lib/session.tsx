import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { readToken } from './api';
interface Session {
  token: string | null;
  setToken: (token: string | null) => void;
  organizationId: string;
  setOrganizationId: (id: string) => void;
}
const SessionContext = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [token, updateToken] = useState(readToken);
  const [organizationId, updateOrganization] = useState(
    () => sessionStorage.getItem('visora.organization') ?? '',
  );
  const setToken = useCallback(
    (next: string | null) => {
      if (next) sessionStorage.setItem('visora.token', next);
      else {
        sessionStorage.removeItem('visora.token');
        sessionStorage.removeItem('visora.organization');
        updateOrganization('');
      }
      client.clear();
      updateToken(next);
    },
    [client],
  );
  const setOrganizationId = useCallback((id: string) => {
    sessionStorage.setItem('visora.organization', id);
    updateOrganization(id);
  }, []);
  useEffect(() => {
    const listener = () => setToken(null);
    window.addEventListener('visora:unauthorized', listener);
    return () => window.removeEventListener('visora:unauthorized', listener);
  }, [setToken]);
  return (
    <SessionContext.Provider
      value={{ token, setToken, organizationId, setOrganizationId }}
    >
      {children}
    </SessionContext.Provider>
  );
}
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is required');
  return value;
}
