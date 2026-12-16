export interface User {
  id: string;
  email: string;
  timezone: string;
}

/** One entry of the server's `error.details`: which field, and what is wrong with it. */
export interface ErrorDetail {
  path: string;
  message: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  timezone?: string;
}
