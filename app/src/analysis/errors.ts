export class AnalysisError extends Error {
  constructor(public code: 'too-short' | 'silent' | 'failed', message: string) {
    super(message);
    this.name = 'AnalysisError';
  }
}
