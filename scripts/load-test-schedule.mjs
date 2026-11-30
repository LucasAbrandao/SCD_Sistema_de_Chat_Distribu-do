// Schedules waves against an absolute monotonic origin; send callbacks are not awaited.
export async function schedule({
  waves,
  users,
  interval,
  origin,
  now,
  sleep,
  send,
  cancelled = () => false,
  startWave = () => {},
  endWave = () => {},
}) {
  for (let wave = 0; wave < waves; wave++) {
    if (cancelled()) break;
    const scheduled = origin + wave * interval;
    await sleep(Math.max(0, scheduled - now()));
    if (cancelled()) break;
    startWave(wave);
    for (let user = 0; user < users && !cancelled(); user++) send(wave, user, scheduled);
    endWave(wave);
  }
}
