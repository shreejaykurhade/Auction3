// Runs agent transactions one at a time per server instance, so two ticks never race for the broadcaster's nonce
// or both outbid the same high bid.
let queue = Promise.resolve();
export function serial(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}
