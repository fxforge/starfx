import { sleep, suspend } from "effection";
import { raceMap } from "../fx/race.js";
import { run } from "../index.js";
import { expect, test } from "../test.js";

test("raceMap waits for loser cleanup before returning the winner", async () => {
  const events: string[] = [];

  const result = await run(function* () {
    const winner = yield* raceMap({
      fast: function* () {
        events.push("fast");
        return "winner";
      },
      slow: function* () {
        try {
          yield* suspend();
        } finally {
          yield* sleep(0);
          events.push("slow halted");
        }
        return "loser";
      },
    });
    expect(events).toEqual(["fast", "slow halted"]);
    return winner;
  });

  expect(result).toEqual({ fast: "winner" });
});
