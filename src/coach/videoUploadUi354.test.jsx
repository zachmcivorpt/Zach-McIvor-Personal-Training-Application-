// @vitest-environment jsdom
//
// #354: chat uploads in the UI — the coach's thread shows each upload as
// its own bubble with live status, Pause / Cancel (Cancel asks first),
// several at once, and a video sent while replying to a form check keeps
// the reply link (it used to be dropped). Plus the status wording.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { uploadStatusLine, formatEta } from "../components/UploadQueue";

const h = vi.hoisted(() => ({ attempts: [], sent: [] }));
vi.mock("../lib/AppContext", () => ({
  useApp: () => ({
    db: {
      messages: {
        c1: [{ id: "m1", from: "client", clientId: "c1", text: "", date: 1, attachment: { type: "video", url: "https://x/v.mp4", formCheck: { exerciseId: "e1", exerciseName: "Bench Press", setNumber: 2 } } }],
      },
    },
    sendMessage: vi.fn(),
    updateUser: vi.fn(),
  }),
}));
vi.mock("../lib/uploads/chatUploads", async () => {
  const { createUploadManager, useUploadJobs, useUploadSelect } = await import("../lib/uploads/uploadManager");
  const { memoryUploadStore } = await import("../lib/uploads/uploadStore");
  const { uploadError } = await import("../lib/uploads/resumableUpload");
  const { useMemo } = await import("react");
  const chatUploads = createUploadManager({
    store: memoryUploadStore(),
    prepare: async (kind, clientId, file, { stamp }) => ({ blob: file, type: kind, label: "Video", name: file.name, path: `messageVideos/${clientId}/${stamp}_${file.name}`, metadata: {} }),
    upload: (args) =>
      new Promise((resolve, reject) => {
        args.signal.addEventListener("abort", () => reject(uploadError("aborted", "stopped")));
        h.attempts.push({ args, resolve, reject });
      }),
    createObjectURL: () => null,
  });
  chatUploads.attach({ uid: "coach-1", send: (...a) => h.sent.push(a) });
  return {
    chatUploads,
    useThreadUploads: (clientId, from) => {
      const all = useUploadJobs(chatUploads);
      return useMemo(() => all.filter((j) => j.clientId === clientId && j.from === from && j.status !== "done"), [all, clientId, from]);
    },
    useThreadUploadCount: (clientId, from) => useUploadSelect(chatUploads, (all) => all.filter((j) => j.clientId === clientId && j.from === from && j.status !== "done").length),
  };
});

afterEach(cleanup);
const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
};

describe("coach chat uploads (#354)", () => {
  it("queues several videos, shows each with status, pause and a confirmed cancel; a reply video keeps its form-check link", async () => {
    const { ThreadMessages } = await import("./CoachMessages");
    render(<ThreadMessages client={{ id: "c1", name: "Alice" }} />);
    fireEvent.click(screen.getByText("Reply with feedback"));
    const input = document.querySelector('input[type="file"][accept="video/*"]');
    expect(input.multiple).toBe(true);
    const a = new File([new Uint8Array(2000)], "demo.mp4", { type: "video/mp4", lastModified: 1 });
    const b = new File([new Uint8Array(3000)], "second.mp4", { type: "video/mp4", lastModified: 2 });
    fireEvent.change(input, { target: { files: [a, b] } });
    await settle();
    const bubbles = screen.getAllByTestId("upload-bubble");
    expect(bubbles).toHaveLength(2);
    expect(bubbles.map((el) => el.dataset.status)).toEqual(["uploading", "queued"]);
    expect(screen.getAllByTestId("upload-status")[1].textContent).toMatch(/^Next in line/);
    // composer stays usable while uploading (attach more any time)
    expect(screen.getByLabelText("Add an attachment").disabled).toBe(false);

    act(() => h.attempts[0].args.onProgress(1000, 2000, 0));
    expect(screen.getAllByTestId("upload-status")[0].textContent).toMatch(/^50% · /);

    // Cancel asks first
    fireEvent.click(screen.getAllByLabelText("Cancel upload")[1]);
    expect(screen.getByText("Cancel this upload?")).toBeTruthy();
    fireEvent.click(screen.getByText("Keep it"));
    expect(screen.getAllByTestId("upload-bubble")).toHaveLength(2);
    fireEvent.click(screen.getAllByLabelText("Cancel upload")[1]);
    fireEvent.click(screen.getByText("Cancel upload"));
    await settle();
    expect(screen.getAllByTestId("upload-bubble")).toHaveLength(1);

    // Pause → Resume
    fireEvent.click(screen.getByLabelText("Pause upload"));
    await settle();
    expect(screen.getByTestId("upload-bubble").dataset.status).toBe("paused");
    fireEvent.click(screen.getByLabelText("Resume upload"));
    await settle();
    await act(async () => h.attempts.at(-1).resolve({ url: "https://x/demo.mp4" }));
    await settle();
    expect(screen.queryAllByTestId("upload-bubble")).toHaveLength(0);
    expect(h.sent).toHaveLength(1);
    const [clientId, from, , attachment, extra] = h.sent[0];
    expect([clientId, from]).toEqual(["c1", "coach"]);
    expect(attachment).toMatchObject({ type: "video", url: "https://x/demo.mp4" });
    expect(extra.replyTo).toEqual({ messageId: "m1", exerciseId: "e1", exerciseName: "Bench Press" });
  });
});

describe("upload status wording (#354)", () => {
  it("says what is happening in plain words", () => {
    expect(uploadStatusLine({ status: "waiting", waitingFor: "network" })).toBe("No connection — it'll carry on by itself");
    expect(uploadStatusLine({ status: "waiting", waitingFor: "retry" })).toBe("Connection dropped — retrying…");
    expect(uploadStatusLine({ status: "paused", bytesSent: 25, size: 100 })).toBe("Paused at 25%");
    expect(uploadStatusLine({ status: "uploading", bytesSent: 5 * 1048576, size: 20 * 1048576, speed: 1048576, eta: 15 })).toBe("25% · 5.0 MB of 20 MB · 1.0 MB/s · 15s left");
    expect(uploadStatusLine({ status: "queued", bytesSent: 10 })).toBe("Carrying on from where it stopped…");
    expect(uploadStatusLine({ status: "sending" })).toBe("Uploaded — sending…");
    expect(formatEta(125)).toBe("2m 05s left");
    expect(formatEta(null)).toBeNull();
  });
});
