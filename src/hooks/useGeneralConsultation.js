import { useCallback, useEffect, useState } from 'react';
import { getDoctors } from '../services/consultService';
import { invalidateApiCache } from '../services/apiClient';
import { selectGeneralConsultationDoctors } from '../consult/generalConsultation';

export default function useGeneralConsultation({ pageSize, search = '' }) {
  const [request, setRequest] = useState({ version: 0, refresh: false, search: '' });
  const [result, setResult] = useState(null);
  const key = JSON.stringify([pageSize, search, request.version]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let next;
      try {
        const response = await getDoctors({
          is_general_consultation: true,
          page: 1,
          page_size: pageSize,
          search: search || undefined,
        });
        const failed = !response || response.success === false;
        next = {
          key,
          doctors: failed ? [] : selectGeneralConsultationDoctors(response),
          failed,
        };
      } catch {
        next = { key, doctors: [], failed: true };
      }
      if (alive) setResult({ ...next, version: request.version });
    })();
    return () => {
      alive = false;
    };
  }, [key, pageSize, search, request.version]);

  const refresh = useCallback(() => {
    invalidateApiCache('customers/doctors/');
    setRequest((prev) => ({ version: prev.version + 1, refresh: true, search }));
  }, [search]);

  const retry = useCallback(() => {
    invalidateApiCache('customers/doctors/');
    setRequest((prev) => ({ version: prev.version + 1, refresh: false, search: '' }));
  }, []);

  const pending = result?.key !== key;
  const refreshing =
    pending &&
    request.refresh &&
    request.search === search &&
    Boolean(result) &&
    result.version !== request.version;
  const loading = pending && !refreshing;

  return {
    doctors: result?.doctors || [],
    loading,
    refreshing,
    failed: !pending && Boolean(result?.failed),
    refresh,
    retry,
  };
}
