// Voice mode's speech queue: Kwame's answer arrives in pieces while it's
// written, and plays in order, one after the other, then says it's done.

const played: string[] = [];
let finishCurrent: (() => void) | null = null;

jest.mock("expo-audio", () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  createAudioPlayer: jest.fn(() => {
    let current = "";
    let listener: ((st: any) => void) | null = null;
    return {
      replace: ({ uri }: { uri: string }) => { current = uri; },
      play: () => {
        played.push(current);
        finishCurrent = () => listener?.({ duration: 1, currentTime: 1, didJustFinish: true });
      },
      pause: jest.fn(),
      setPlaybackRate: jest.fn(),
      addListener: (_: string, cb: (st: any) => void) => {
        listener = cb;
        return { remove: () => { if (listener === cb) listener = null; } };
      },
    };
  }),
}));

jest.mock("expo-file-system", () => {
  let n = 0;
  return {
    Paths: { cache: "cache" },
    File: class {
      uri: string;
      constructor(_dir: string, name: string) { this.uri = `file:///${name.replace(/^kwame-\d+-\d+/, `piece-${++n}`)}`; }
      write() {}
    },
  };
});

jest.mock("@/services/ai", () => ({ AiService: { speak: jest.fn() } }));

import { setAudioModeAsync } from "expo-audio";
import { holdMic, play, speech, useKwameAudio } from "../audio";

const settle = () => new Promise((r) => setTimeout(r, 0));

async function finishPiece() {
  const f = finishCurrent;
  finishCurrent = null;
  f?.();
  await settle();
}

beforeEach(() => {
  played.length = 0;
  finishCurrent = null;
  speech.begin();
});

describe("speech", () => {
  it("plays the pieces in order and says when the last one is done", async () => {
    const done = jest.fn();
    speech.push("AAA", "audio/mpeg");
    speech.push("BBB", "audio/mpeg");
    await settle();
    expect(played).toHaveLength(1);
    expect(useKwameAudio.getState().playingId).toBe("voice");

    speech.end(done);
    await finishPiece();
    expect(played).toHaveLength(2);
    expect(done).not.toHaveBeenCalled();

    await finishPiece();
    expect(done).toHaveBeenCalledTimes(1);
    expect(useKwameAudio.getState().playingId).toBeNull();
  });

  it("keeps going when a piece arrives after the one before has finished", async () => {
    const done = jest.fn();
    speech.push("AAA", "audio/mpeg");
    await settle();
    await finishPiece();
    speech.push("BBB", "audio/mpeg");
    await settle();
    expect(played).toHaveLength(2);
    speech.end(done);
    await finishPiece();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("is done at once when nothing was said", () => {
    const done = jest.fn();
    speech.end(done);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("goes silent when interrupted, and never says it's done", async () => {
    const done = jest.fn();
    speech.push("AAA", "audio/mpeg");
    speech.push("BBB", "audio/mpeg");
    await settle();
    speech.end(done);
    speech.cancel();
    await finishPiece();
    expect(played).toHaveLength(1);
    expect(done).not.toHaveBeenCalled();
    expect(useKwameAudio.getState().playingId).toBeNull();
  });

  it("stops when the rider plays a message instead", async () => {
    const done = jest.fn();
    speech.push("AAA", "audio/mpeg");
    speech.push("BBB", "audio/mpeg");
    speech.end(done);
    await settle();
    await play("42", "https://api.example/kwame/media/42/voice.m4a");
    expect(useKwameAudio.getState().playingId).toBe("42");
    await finishPiece();
    expect(played).toEqual([expect.stringContaining("piece-"), "https://api.example/kwame/media/42/voice.m4a"]);
    expect(done).not.toHaveBeenCalled();
  });
});

describe("the mic held open while Kwame speaks (talk to interrupt)", () => {
  afterEach(() => holdMic(false));

  it("leaves the audio session alone, so the recording isn't stopped (iOS)", async () => {
    (setAudioModeAsync as jest.Mock).mockClear();
    holdMic(true);
    await play("voice", "file:///held.mp3");
    expect(setAudioModeAsync).not.toHaveBeenCalled();
    holdMic(false);
    await play("voice", "file:///free.mp3");
    expect(setAudioModeAsync).toHaveBeenCalledWith({ allowsRecording: false, playsInSilentMode: true });
  });
});
