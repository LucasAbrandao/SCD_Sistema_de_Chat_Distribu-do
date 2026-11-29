// Monotonic timestamps keep the availability threshold independent of wall-clock changes.
export class AbortPolicy {
  constructor({ now, utc = () => new Date().toISOString(), limit = 15000 }) {
    this.now = now;
    this.utc = utc;
    this.limit = limit;
    this.waves = new Map();
    this.closed = [];
    this.unavailableSince = undefined;
    this.lastHealth = null;
    this.abort = null;
  }
  stop(reason, details = {}) {
    this.abort ??= { reason, monotonicMs: this.now(), utc: this.utc(), ...details };
  }
  startWave(wave) {
    this.waves.set(wave, { emitted: 0, completed: 0, failures: 0, sealed: false });
  }
  emitted(wave) {
    this.waves.get(wave).emitted++;
  }
  complete(wave, failed) {
    const state = this.waves.get(wave);
    state.completed++;
    if (failed) state.failures++;
    this.close(wave);
  }
  seal(wave) {
    this.waves.get(wave).sealed = true;
    this.close(wave);
  }
  close(wave) {
    const state = this.waves.get(wave);
    if (!state.sealed || state.closed || state.completed !== state.emitted) return;
    state.closed = true;
    this.closed.push({ wave, emitted: state.emitted, failures: state.failures });
    const denominator = this.closed.reduce((sum, item) => sum + item.emitted, 0);
    const numerator = this.closed.reduce((sum, item) => sum + item.failures, 0);
    if (denominator && numerator / denominator > 0.1)
      this.stop('wave failures', { wave, numerator, denominator });
  }
  health(ok, evidence) {
    this.lastHealth = evidence;
    if (ok) this.unavailableSince = undefined;
    else this.unavailableSince ??= this.now();
    this.checkHealth();
  }
  checkHealth() {
    if (this.unavailableSince !== undefined && this.now() - this.unavailableSince >= this.limit)
      this.stop('availability', { since: this.unavailableSince, lastHealth: this.lastHealth });
  }
}
