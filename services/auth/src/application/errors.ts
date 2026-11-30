export class RegistrationError extends Error {
  constructor(
    public code: 'FORBIDDEN' | 'VALIDATION_ERROR' | 'CONFLICT',
    message: string,
  ) {
    super(message);
  }
}
export class AuthenticationError extends Error {
  readonly code = 'UNAUTHENTICATED';
  constructor() {
    super('Autenticação necessária.');
  }
}
