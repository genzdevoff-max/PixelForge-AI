export class PhaseNotImplementedError extends Error {
  public readonly phase: string;
  public readonly feature: string;

  constructor(feature: string, phase = 'a later phase') {
    super(`${feature} is scheduled for ${phase}.`);
    this.name = 'PhaseNotImplementedError';
    this.feature = feature;
    this.phase = phase;
  }
}

export interface ServiceResult<T> {
  status: 'ok' | 'unimplemented' | 'error';
  data?: T;
  message?: string;
  plannedPhase?: string;
}
