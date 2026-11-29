import type { RunRecord } from '../types/models';
import { apiGet } from './apiClient';

export const recordsApi = {
  listRecords(): Promise<RunRecord[]> {
    return apiGet<RunRecord[]>('/runs');
  },
};
