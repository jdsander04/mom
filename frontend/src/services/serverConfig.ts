import { useEffect, useState } from 'react';
import { apiService } from './api';

interface ServerConfig { instacart: boolean; email: boolean; walmart_search: boolean }

/** Which optional services this server has; null until known. */
export function useServerConfig() {
  const [config, setConfig] = useState<ServerConfig | null>(null);
  useEffect(() => {
    apiService.get<ServerConfig>('/config/')
      .then(({ data }) => setConfig(data))
      .catch(() => setConfig({ instacart: false, email: false, walmart_search: false }));
  }, []);
  return config;
}
