import { PUBLIC_ID_PATTERN } from '@modules/shared_component/domain/constants/shared-component.constants';
import { InvalidComponentPublicIdError } from '@modules/shared_component/domain/errors/shared-component.errors';

// Checked before any lookup, so a public caller can't send arbitrary input
// to the database.
export class ComponentPublicId {
  constructor(public readonly value: string) {
    if (!PUBLIC_ID_PATTERN.test(value)) {
      throw new InvalidComponentPublicIdError();
    }
  }
}
