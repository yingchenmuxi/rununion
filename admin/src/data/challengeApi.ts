import type { Challenge, NewChallengeInput } from '../types/models';
import { apiGet, apiPatch, apiPost } from './apiClient';

export const challengeApi = {
  listChallenges(): Promise<Challenge[]> {
    return apiGet<Challenge[]>('/challenges');
  },

  createChallenge(input: NewChallengeInput): Promise<Challenge> {
    return apiPost<Challenge>('/challenges', input);
  },

  endChallenge(id: string): Promise<Challenge> {
    return apiPatch<Challenge>('/challenges/' + encodeURIComponent(id), { status: 'ended' });
  },
};
