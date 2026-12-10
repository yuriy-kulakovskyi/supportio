import { UnauthenticatedError } from '@shared/errors/domain.error';

// Unknown, expired (15 minutes) or already used: Alt Auth doesn't say which,
// and the answer is the same either way, log in again.
export class InvalidLoginCodeError extends UnauthenticatedError {
  constructor() {
    super('Login code is invalid or expired.');
  }
}
