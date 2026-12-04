import { BusinessEntity } from '@modules/business/domain/entities/business.entity';

export interface BusinessDto {
  id: string;
  name: string | null;
  email: string;
  isOnboarded: boolean;
  createdAt: string;
}

export function toBusinessDto(business: BusinessEntity): BusinessDto {
  return {
    id: business.id,
    name: business.name,
    email: business.email,
    isOnboarded: business.isOnboarded,
    createdAt: business.createdAt.toISOString(),
  };
}
