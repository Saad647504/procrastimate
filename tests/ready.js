// Runs once before all tests. Now and then the emulator's database refuses everything for its first seconds, also
// after it says that it is ready. So this asks it something real, and shows the reason if it refuses.
const DOCUMENTS = 'projects/demo-procrastimate/databases/(default)/documents';

export default async function ready() {
  const end = Date.now() + 60_000;
  let last = '';
  for (;;) {
    const answer = await fetch(`http://127.0.0.1:8085/v1/${DOCUMENTS}:batchGet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ documents: [`${DOCUMENTS}/users/nobody`], newTransaction: { readWrite: {} } }),
    }).catch((problem) => ({ text: () => problem.message }));
    if (answer.ok) return;
    const reason = await answer.text();
    if (reason !== last) console.log(`The emulator's database isn't ready (${answer.status}): ${reason}`);
    last = reason;
    if (Date.now() > end) throw Error('The emulator’s database never got ready');
    await new Promise((go) => setTimeout(go, 500));
  }
}
