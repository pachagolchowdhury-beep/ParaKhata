/**
 * Memory self-test: write a note, wait until Geniffy has learned it, check the
 * briefing finds it, then erase the test space.
 *
 *   GENIFFY_API_KEY=... npm run test:memory
 *
 * This is the one place besides src/lib/memory.ts that imports geniffy, because
 * it has to wait on a specific source and erase a throwaway space.
 */
import { Geniffy, GeniffyError } from "geniffy";

async function main() {
  if (!process.env.GENIFFY_API_KEY) {
    console.error("GENIFFY_API_KEY is not set. Export it in this terminal and run again.");
    process.exit(2);
  }
  const client = new Geniffy();
  const spaceName = `test_parakhata_${Date.now()}`;
  const mem = client.space(spaceName);
  let failed = false;

  try {
    const note = "CUST-999 Test Customer ordered 2kg atta on 2026-12-19. Total ₹340, paid ₹100, due ₹240.";
    console.log(`Writing a note to ${spaceName}…`);
    const source = await mem.memories.add({ text: note, saidAt: "2026-12-19" });

    console.log("Waiting for Geniffy to learn it (up to a minute)…");
    const learned = await mem.sources.wait(source.id, { timeoutMs: 90_000 });
    if (learned.status !== "learned") throw new Error(`Source ended as "${learned.status}": ${learned.error ?? "no reason given"}`);

    const briefing = await mem.briefing({ cue: "CUST-999 Test Customer: what is due?" });
    const found = /CUST-999|Test Customer/i.test(briefing) || /240/.test(briefing);
    console.log(found ? "PASS: the briefing brought the note back." : "FAIL: the briefing did not mention the test customer.");
    if (!found) {
      console.log("--- briefing ---\n" + briefing);
      failed = true;
    }
  } catch (e) {
    failed = true;
    if (e instanceof GeniffyError) console.error(`FAIL: ${e.message} (status ${e.status ?? "n/a"}, X-Request-ID ${e.requestId ?? "n/a"})`);
    else console.error("FAIL:", e);
  } finally {
    try {
      await client.forgetSpace(spaceName);
      console.log(`Erased ${spaceName}.`);
    } catch (e) {
      console.error(`Could not erase ${spaceName}. Delete it from the Geniffy app.`, e instanceof Error ? e.message : e);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}

void main();
