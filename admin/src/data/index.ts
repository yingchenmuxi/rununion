import type { AdminRepository } from './repository';
import type { PlatformRepository } from './platformRepository';
import { apiAdminRepository } from './apiRepository';
import { apiPlatformRepository } from './platformApiRepository';

export const repository: AdminRepository = apiAdminRepository;
export const platformRepository: PlatformRepository = apiPlatformRepository;
