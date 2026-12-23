import { SaveQueue, type SaveState } from "@/features/essays/client/save-queue";

describe("SAVE-01 save queue", () => {
  let text: string;
  let sent: string[];
  let states: SaveState[];
  let finish: ((error?: Error) => void)[];
  let queue: SaveQueue<string>;
  const type = (value: string) => {
    text = value;
    queue.changed();
  };

  beforeEach(() => {
    jest.useFakeTimers();
    text = "";
    sent = [];
    states = [];
    finish = [];
    queue = new SaveQueue<string>({
      read: () => text,
      send: (payload) => {
        sent.push(payload);
        return new Promise((resolve, reject) => finish.push((error) => (error ? reject(error) : resolve())));
      },
      onState: (state) => states.push(state),
      isUncertain: (error, isRepeat) =>
        (error as Error).message === "unreachable" || (isRepeat && (error as Error).message === "no_session"),
    });
  });
  afterEach(() => jest.useRealTimers());

  it("saves after a pause and at least every two seconds while typing continues", async () => {
    for (let at = 0; at < 1900; at += 100) {
      type(`${at}`);
      await jest.advanceTimersByTimeAsync(100);
    }
    expect(sent).toEqual([]);
    type("now");
    await jest.advanceTimersByTimeAsync(100);
    expect(sent).toEqual(["now"]);
  });

  it("never calls later typing saved because an older save finished", async () => {
    type("April");
    await jest.advanceTimersByTimeAsync(400);
    type("May");
    finish[0]!();
    await jest.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).not.toBe("saved");
    expect(queue.dirty).toBe(true);
    await jest.advanceTimersByTimeAsync(400);
    expect(sent).toEqual(["April", "May"]);
    finish[1]!();
    await jest.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe("saved");
  });

  it("repeats an uncertain save unchanged before sending newer text", async () => {
    type("one");
    await jest.advanceTimersByTimeAsync(400);
    finish[0]!(new Error("unreachable"));
    await jest.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe("failed");
    type("two");
    const flushed = queue.flush();
    await jest.advanceTimersByTimeAsync(0);
    finish[1]!();
    await jest.advanceTimersByTimeAsync(0);
    finish[2]!();
    expect(await flushed).toBe(true);
    expect(sent).toEqual(["one", "one", "two"]);
  });

  it("keeps an uncertain save when its repeat is refused before the server looks at it", async () => {
    type("one");
    await jest.advanceTimersByTimeAsync(400);
    finish[0]!(new Error("unreachable"));
    await jest.advanceTimersByTimeAsync(0);
    type("two");
    void queue.flush();
    await jest.advanceTimersByTimeAsync(0);
    finish[1]!(new Error("no_session"));
    await jest.advanceTimersByTimeAsync(0);
    expect(queue.settled).toBe(false);
    const flushed = queue.flush();
    await jest.advanceTimersByTimeAsync(0);
    finish[2]!();
    await jest.advanceTimersByTimeAsync(0);
    finish[3]!();
    expect(await flushed).toBe(true);
    expect(sent).toEqual(["one", "one", "one", "two"]);
  });

  it("sends the newest text after a refused save", async () => {
    type("one");
    await jest.advanceTimersByTimeAsync(400);
    finish[0]!(new Error("storage_full"));
    await jest.advanceTimersByTimeAsync(0);
    type("two");
    const flushed = queue.flush();
    await jest.advanceTimersByTimeAsync(0);
    finish[1]!();
    expect(await flushed).toBe(true);
    expect(sent).toEqual(["one", "two"]);
  });
});
