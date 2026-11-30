// Keep completion idempotent when a late acknowledgement follows a timeout.
export function settlement({
  account,
  policy,
  wave,
  senderId,
  clientMessageId,
  now,
  sentAt,
  onSettle,
}) {
  let settled = false;
  const finish = (failed) => {
    if (settled) return false;
    settled = true;
    policy.complete(wave, failed);
    onSettle();
    return true;
  };
  return {
    timeout() {
      if (settled) return;
      account.timeout(senderId, clientMessageId);
      finish(true);
    },
    ack(response) {
      if (!settled) {
        const timedOut = now() - sentAt >= 5000;
        if (timedOut) account.timeout(senderId, clientMessageId);
        finish(timedOut || !response?.ok);
      }
      account.ack(senderId, clientMessageId, response);
    },
  };
}

export async function audit(result, operation) {
  result.audit = { status: 'in progress' };
  try {
    await operation();
    result.audit = { status: 'complete' };
  } catch (error) {
    result.audit = { status: 'failed', error: error.message };
    throw error;
  }
}
