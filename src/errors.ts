export class StoaPayError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = "StoaPayError";
    this.code = code;
    this.details = details;
  }
}

export class TermsRejected extends StoaPayError {
  constructor(message: string, details?: unknown) {
    super("TERMS_REJECTED", message, details);
    this.name = "TermsRejected";
  }
}

export class FundingRequired extends StoaPayError {
  constructor(message: string, details?: unknown) {
    super("FUNDING_REQUIRED", message, details);
    this.name = "FundingRequired";
  }
}
