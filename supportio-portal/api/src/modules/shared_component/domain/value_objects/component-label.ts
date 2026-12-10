import { LABEL_MAX_LENGTH } from '@modules/shared_component/domain/constants/shared-component.constants';
import { InvalidComponentLabelError } from '@modules/shared_component/domain/errors/shared-component.errors';

// The text the widget shows next to the number, e.g. "Call support".
export class ComponentLabel {
  public readonly value: string;

  constructor(value: string) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > LABEL_MAX_LENGTH) {
      throw new InvalidComponentLabelError(LABEL_MAX_LENGTH);
    }
    this.value = trimmed;
  }
}
