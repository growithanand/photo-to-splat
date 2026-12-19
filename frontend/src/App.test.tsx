// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { api } from "./api";
import { App } from "./App";
import { pageTitle, readRoute, runLink } from "./navigation";
import { plural } from "./labels";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
}));
const sceneId = "a".repeat(32),
  runId = "c".repeat(32);
let data: any;
let failRun = false;
let failState = false;
let runDetail: Record<string, unknown> = {};
const mockApi = vi.mocked(api);

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", "/#/scenes");
  window.scrollTo = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  failRun = failState = false;
  runDetail = {};
  data = {
    scenes: [
      {
        id: sceneId,
        name: "Vase",
        images: [],
        created: "2026-01-01T00:00:00Z",
      },
    ],
    runs: [],
    trash: [],
    viewers: {},
    diagnostic: { state: "unsupported", verified: false, checks: [] },
    settings: {
      workspace: "C:\\UX test",
      runtime: {
        mode: "auto",
        distro: "Ubuntu",
        train_prefix: "",
        sfm_prefix: "",
      },
    },
    setup: { state: "idle" },
    setup_profile: "test-profile",
    setup_reviewed: false,
    stages: [
      { id: "verify", label: "Verifying GPU execution" },
      { id: "train", label: "Learning the Gaussian scene" },
    ],
  };
  mockApi.mockReset();
  mockApi.mockImplementation(async (path, body: any, method) => {
    if (path === "/state") {
      if (failState) throw new Error("Cannot reach the local app.");
      return structuredClone({
        ...data,
        runs: data.runs.filter((r: any) =>
          data.scenes.some((s: any) => s.id === r.scene_id),
        ),
      });
    }
    if (path === "/scenes") {
      const scene = {
        id: "b".repeat(32),
        name: body.name,
        images: [],
        created: new Date().toISOString(),
      };
      data.scenes.unshift(scene);
      return scene;
    }
    if (path === "/setup/review") {
      data.setup_reviewed = body.reviewed;
      return { reviewed: body.reviewed };
    }
    if (path === "/setup") {
      data.setup = { state: "running" };
      return data.setup;
    }
    if (path === "/setup/log") return { text: "Temporary installation log" };
    if (path.startsWith("/background/") && path.endsWith("/stop")) {
      data.background.stop_requested = true;
      return { stopping: true };
    }
    if (path.startsWith("/diagnostics")) return { started: true };
    if (path.endsWith("/restore")) {
      const scene = data.trash.shift();
      delete scene.deleted_at;
      data.scenes.push(scene);
      return scene;
    }
    if (path === "/trash/purge") {
      const ids = body.scene_ids as string[];
      data.trash = data.trash.filter((scene: any) => !ids.includes(scene.id));
      data.runs = data.runs.filter((run: any) => !ids.includes(run.scene_id));
      return { deleted_scene_ids: ids, failed: [] };
    }
    if (method === "DELETE") {
      const scene = data.scenes.shift();
      scene.deleted_at = new Date().toISOString();
      data.trash.push(scene);
      return scene;
    }
    if (method === "PATCH") {
      data.scenes[0].name = body.name;
      return data.scenes[0];
    }
    if (path.endsWith("/estimate"))
      return {
        working_low_bytes: 1024 ** 3,
        working_high_bytes: 3 * 1024 ** 3,
        free_bytes: 100 * 1024 ** 3,
      };
    if (path === `/runs/${runId}`) {
      if (failRun) throw new Error("The run could not be loaded.");
      return {
        ...data.runs[0],
        images: [],
        camera_report: null,
        metrics: null,
        renders: [],
        export_ready: false,
        ...runDetail,
      };
    }
    throw new Error(`Unexpected request ${method || "GET"} ${path}`);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("workspace navigation and scene management", () => {
  it("makes Workspace clickable and supports browser Back", async () => {
    render(<App />);
    await screen.findByRole("link", { name: "Open Vase" });
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
        "link",
        { name: "Workspace" },
      ),
    );
    await screen.findByRole("heading", {
      name: "Overview",
    });
    history.back();
    await screen.findByRole("heading", {
      name: "My scenes",
    });
  });
  it("restores a deep run URL after refresh and links back to its scene", async () => {
    data.runs = [
      {
        id: runId,
        scene_id: sceneId,
        scene_name: "Vase",
        status: "complete",
        stage: "complete",
        completed: ["verify", "train"],
        created: "2026-01-01",
        settings: { steps: 7000, max_size: 1600 },
      },
    ];
    history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
    render(<App />);
    await screen.findByRole("heading", { name: "Vase" });
    expect(screen.getByRole("button", { name: "Back to scene" })).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
        "link",
        { name: "Vase" },
      ),
    );
    await screen.findByRole("heading", { name: "Bring your photos together." });
    expect(location.hash).toBe(`#/scenes/${sceneId}`);
  });
  it("can cancel deletion, move a scene to Trash, and undo", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete Vase" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    expect(mockApi.mock.calls.some((call) => call[2] === "DELETE")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete Vase" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Move to Trash",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: "Open Vase" }),
      ).not.toBeInTheDocument(),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await screen.findByRole("heading", { name: "Vase" });
    expect(data.trash).toHaveLength(0);
    expect(data.scenes).toHaveLength(1);
  });
  it("renames scenes and rejects whitespace-only names", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Rename Vase" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox", { name: "Scene name" }), {
      target: { value: "   " },
    });
    expect(dialog.getByRole("button", { name: "Save name" })).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox", { name: "Scene name" }), {
      target: { value: "  Desk sculpture  " },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save name" }));
    await screen.findByRole("link", { name: "Open Desk sculpture" });
    expect(data.scenes[0].name).toBe("Desk sculpture");
  });
  it("explains when an active reconstruction prevents deletion", async () => {
    data.runs = [{ id: runId, scene_id: sceneId, status: "queued" }];
    render(<App />);
    expect(
      await screen.findByRole("button", { name: "Delete Vase" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Stop this scene’s active runs before deleting it."),
    ).toBeVisible();
  });
  it("offers a clear search reset and recovery from stale scene links", async () => {
    const view = render(<App />);
    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search scenes" }),
      { target: { value: "missing" } },
    );
    expect(
      screen.queryByRole("link", { name: "Open Vase" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("link", { name: "Open Vase" })).toBeVisible();
    view.unmount();
    history.replaceState(null, "", `/#/scenes/${"d".repeat(32)}`);
    render(<App />);
    await screen.findByRole("heading", { name: "This page is unavailable." });
    expect(screen.getByRole("link", { name: "Check Trash" })).toHaveAttribute(
      "href",
      "#/trash",
    );
  });
  it("recovers from a run request failure instead of spinning forever", async () => {
    data.runs = [
      {
        id: runId,
        scene_id: sceneId,
        scene_name: "Vase",
        status: "complete",
        stage: "complete",
        completed: ["train"],
        settings: { steps: 7000, max_size: 1600 },
      },
    ];
    failRun = true;
    history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
    render(<App />);
    const retry = await screen.findByRole("button", { name: "Retry run" });
    failRun = false;
    fireEvent.click(retry);
    await screen.findByRole("heading", { name: "Vase" });
    expect(screen.queryByText("Opening run…")).not.toBeInTheDocument();
  });
  it("can retry the connection when the local app was stopped", async () => {
    failState = true;
    render(<App />);
    const retry = await screen.findByRole("button", {
      name: "Retry connection",
    });
    failState = false;
    fireEvent.click(retry);
    await screen.findByRole("link", { name: "Open Vase" });
  });
});

it("keeps importing while the user returns to the scene library", async () => {
  history.replaceState(null, "", `/#/scenes/${sceneId}`);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, options) => {
      requests++;
      if (requests === 1) await gate;
      const files = (options.body as FormData).getAll("files") as File[];
      const imported = files.map((file) => ({
        id: String(
          data.scenes[0].images.length + files.indexOf(file) + 1,
        ).padStart(32, "0"),
        name: file.name,
        width: 80,
        height: 60,
        bytes: 1,
      }));
      data.scenes[0].images.push(...imported);
      return { ok: true, json: async () => ({ imported, errors: [] }) };
    }),
  );
  render(<App />);
  const input = await screen.findByLabelText("Import individual photos");
  fireEvent.change(input, {
    target: {
      files: Array.from(
        { length: 16 },
        (_, i) => new File(["photo"], `photo-${i}.jpg`, { type: "image/jpeg" }),
      ),
    },
  });
  await screen.findByText(/Importing: 0\/16 files/);
  fireEvent.click(screen.getByRole("button", { name: /My scenes/ }));
  await screen.findByRole("heading", {
    name: "My scenes",
  });
  release();
  await screen.findByText(/Import complete: 16\/16 files imported/);
  expect(requests).toBe(2);
  expect(data.scenes[0].images).toHaveLength(16);
});

it("shows an already running viewer after reopening a run URL", async () => {
  data.runs = [
    {
      id: runId,
      scene_id: sceneId,
      scene_name: "Vase",
      status: "complete",
      stage: "complete",
      completed: ["train"],
      settings: { steps: 7000, max_size: 1600 },
    },
  ];
  data.viewers[runId] = { url: "http://localhost:7010" };
  history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
  render(<App />);
  expect(
    await screen.findByRole("link", { name: "Open interactive scene" }),
  ).toHaveAttribute("href", "http://localhost:7010");
  expect(screen.getByRole("button", { name: "Stop viewer" })).toBeVisible();
});

it("rejects malformed routes and retains valid scene/run identifiers", () => {
  expect(readRoute("#/unknown").page).toBe("missing");
  expect(readRoute("#/scenes/not-a-scene").page).toBe("missing");
  expect(readRoute(runLink(sceneId, runId))).toEqual({
    page: "scenes",
    sceneId,
    runId,
  });
});

it("keeps excluded photos and working settings after navigation and refresh", async () => {
  data.scenes[0].images = [
    { id: "e".repeat(32), name: "photo.jpg", width: 80, height: 60, bytes: 50 },
  ];
  history.replaceState(null, "", `/#/scenes/${sceneId}`);
  const view = render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Deselect all" }));
  fireEvent.change(screen.getByLabelText("Training steps"), {
    target: { value: "4321" },
  });
  fireEvent.click(screen.getByRole("button", { name: /My scenes/ }));
  fireEvent.click(await screen.findByRole("link", { name: "Open Vase" }));
  await screen.findByText(/0 selected for the next run/);
  expect(screen.getByLabelText("Training steps")).toHaveValue(4321);
  view.unmount();
  render(<App />);
  await screen.findByText(/0 selected for the next run/);
  expect(screen.getByLabelText("Training steps")).toHaveValue(4321);
});

it("shows an action failure inside the open dialog", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Rename Vase" }));
  mockApi.mockRejectedValueOnce(new Error("The workspace is read-only."));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Save name",
    }),
  );
  expect(
    await within(screen.getByRole("dialog")).findByRole("alert"),
  ).toHaveTextContent("The workspace is read-only.");
  expect(screen.getByRole("dialog")).toBeVisible();
});

function readyCapture() {
  data.diagnostic = { state: "ready", verified: true, checks: [] };
  data.scenes[0].images = Array.from({ length: 12 }, (_, index) => ({
    id: String(index + 1).padStart(32, "0"),
    name: `photo-${index}.jpg`,
    width: 80,
    height: 60,
    bytes: 50,
  }));
  history.replaceState(null, "", `/#/scenes/${sceneId}`);
}

function trashScenes(count = 1) {
  data.trash = Array.from({ length: count }, (_, index) => ({
    id: String(index + 7).padStart(32, "0"),
    name: `Discarded ${index + 1}`,
    images: [],
    created: "2026-01-01",
    deleted_at: "2026-01-02",
  }));
  history.replaceState(null, "", "/#/trash");
}

it("keeps Empty Trash visible but disabled when nothing is deleted", async () => {
  history.replaceState(null, "", "/#/trash");
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "Empty Trash" }),
  ).toBeDisabled();
});

it("can cancel Empty Trash without deleting anything", async () => {
  trashScenes(2);
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Empty Trash" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(
    dialog.getByRole("button", { name: "Delete permanently" }),
  ).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(mockApi.mock.calls.some(([path]) => path === "/trash/purge")).toBe(
    false,
  );
  expect(data.trash).toHaveLength(2);
});

it("requires DELETE before emptying the listed scenes", async () => {
  trashScenes(2);
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Empty Trash" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Type DELETE to confirm" }),
    { target: { value: "delete" } },
  );
  expect(
    dialog.getByRole("button", { name: "Delete permanently" }),
  ).toBeDisabled();
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Type DELETE to confirm" }),
    { target: { value: "DELETE" } },
  );
  fireEvent.click(dialog.getByRole("button", { name: "Delete permanently" }));
  await screen.findByRole("heading", { name: "Trash is empty." });
  expect(data.scenes).toHaveLength(1);
});

it("does not include scenes newly trashed after the confirmation was opened", async () => {
  trashScenes();
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Empty Trash" }));
  const original = data.trash[0].id;
  data.trash.push({
    id: "f".repeat(32),
    name: "Arrived later",
    images: [],
    created: "2026-01-01",
    deleted_at: "2026-01-02",
  });
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Type DELETE to confirm" }),
    { target: { value: "DELETE" } },
  );
  fireEvent.click(dialog.getByRole("button", { name: "Delete permanently" }));
  await screen.findByRole("heading", { name: "Arrived later" });
  expect(
    mockApi.mock.calls.find(([path]) => path === "/trash/purge")?.[1],
  ).toMatchObject({ scene_ids: [original] });
});

it("can permanently delete one trash entry while retaining another", async () => {
  trashScenes(2);
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Delete Discarded 1 permanently",
    }),
  );
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Type DELETE to confirm" }),
    { target: { value: "DELETE" } },
  );
  fireEvent.click(dialog.getByRole("button", { name: "Delete permanently" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("heading", { name: "Discarded 2" })).toBeVisible();
});

it("offers retry and blocks restoring a partially deleted scene", async () => {
  trashScenes();
  const normal = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path, body, method) => {
    if (path === "/trash/purge") {
      data.trash[0].purging = true;
      data.trash[0].purge_error = "A file is still open.";
      return {
        deleted_scene_ids: [],
        failed: [
          { scene_id: data.trash[0].id, message: "A file is still open." },
        ],
      };
    }
    return normal(path, body, method);
  });
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Empty Trash" }));
  let dialog = within(screen.getByRole("dialog"));
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Type DELETE to confirm" }),
    { target: { value: "DELETE" } },
  );
  fireEvent.click(dialog.getByRole("button", { name: "Delete permanently" }));
  await waitFor(() =>
    expect(
      within(screen.getByRole("dialog")).getByRole("alert"),
    ).toHaveTextContent("A file is still open."),
  );
  dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(
    screen.getByRole("button", { name: "Restore Discarded 1" }),
  ).toBeDisabled();
  expect(screen.getByText("Retry deletion")).toBeVisible();
});

it("blocks permanent deletion when another unidentified task owns the workspace", async () => {
  trashScenes();
  data.activity = { kind: "external", message: "Another task is active." };
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "Empty Trash" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Delete Discarded 1 permanently" }),
  ).toBeDisabled();
});

it("allows unrelated trash cleanup while a saved-model viewer is open", async () => {
  trashScenes();
  data.runs = [
    {
      id: runId,
      scene_id: sceneId,
      scene_name: "Vase",
      status: "complete",
      settings: { steps: 7000, max_size: 1600 },
    },
  ];
  data.viewers[runId] = { url: "http://localhost:7010" };
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "Empty Trash" }),
  ).toBeEnabled();
});

it.each(["running", "queued"])(
  "blocks a new reconstruction while another scene is %s",
  async (status) => {
    readyCapture();
    const otherScene = "d".repeat(32);
    data.scenes.push({
      id: otherScene,
      name: "Other scene",
      images: [],
      created: "2026-01-01",
    });
    data.runs = [
      {
        id: runId,
        scene_id: otherScene,
        scene_name: "Other scene",
        status,
        settings: { steps: 7000, max_size: 1600 },
      },
    ];
    render(<App />);
    expect(
      await screen.findByRole("button", { name: "Reconstruction in progress" }),
    ).toBeDisabled();
    expect(
      screen
        .getAllByRole("link", { name: "View active run" })
        .every(
          (link) => link.getAttribute("href") === runLink(otherScene, runId),
        ),
    ).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Reconstruction in progress" }),
    );
    expect(mockApi.mock.calls.some(([path]) => path.endsWith("/runs"))).toBe(
      false,
    );
  },
);

it("admits only one start request during rapid clicks", async () => {
  readyCapture();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const normal = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path, body, method) => {
    if (path === `/scenes/${sceneId}/runs`) {
      await gate;
      const run = {
        id: runId,
        scene_id: sceneId,
        scene_name: "Vase",
        status: "queued",
        stage: "queued",
        completed: [],
        settings: body,
        created: "2026-01-01",
      };
      data.runs = [run];
      return run;
    }
    return normal(path, body, method);
  });
  render(<App />);
  const start = await screen.findByRole("button", {
    name: "Start reconstruction",
  });
  expect(start).toBeEnabled();
  fireEvent.click(start);
  fireEvent.click(start);
  expect(
    await screen.findByRole("button", { name: "Starting…" }),
  ).toBeDisabled();
  expect(
    mockApi.mock.calls.filter(([path]) => path === `/scenes/${sceneId}/runs`),
  ).toHaveLength(1);
  release();
  await screen.findByRole("heading", { name: "In the queue" });
});

it.each(["setup", "verification", "viewer", "external"])(
  "disables Start while %s owns the workspace",
  async (kind) => {
    readyCapture();
    data.activity = { kind, message: "The workspace is occupied." };
    render(<App />);
    expect(
      await screen.findByRole("button", { name: "Start reconstruction" }),
    ).toBeDisabled();
    expect(
      screen.getAllByText("The workspace is occupied.").length,
    ).toBeGreaterThan(0);
  },
);

it("keeps Resume, tool checks and settings changes disabled during other work", async () => {
  readyCapture();
  data.runs = [
    {
      id: runId,
      scene_id: sceneId,
      scene_name: "Vase",
      status: "failed",
      stage: "train",
      completed: [],
      settings: { steps: 7000, max_size: 1600 },
    },
  ];
  data.activity = { kind: "setup", message: "Setup is still running." };
  history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
  const view = render(<App />);
  expect(
    await screen.findByRole("button", { name: "Resume run" }),
  ).toBeDisabled();
  view.unmount();
  history.replaceState(null, "", "/#/hardware");
  render(<App />);
  expect(
    await screen.findByRole("button", { name: "Recheck tools" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByText("Advanced / maintenance"));
  expect(
    screen.getByRole("button", { name: "Save runtime settings" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Repair managed tools" }),
  ).toBeDisabled();
});

it("refreshes activity after the server rejects a stale Start request", async () => {
  readyCapture();
  const normal = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path, body, method) => {
    if (path === `/scenes/${sceneId}/runs`) {
      data.runs = [
        {
          id: runId,
          scene_id: sceneId,
          scene_name: "Vase",
          status: "running",
          settings: { steps: 7000, max_size: 1600 },
        },
      ];
      throw new Error("Another reconstruction started in a different tab.");
    }
    return normal(path, body, method);
  });
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Start reconstruction" }),
  );
  expect(
    await screen.findByRole("button", { name: "Reconstruction in progress" }),
  ).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Another reconstruction started in a different tab.",
  );
});

it("keeps missing tools visible in the compact system summary and links to all checks", async () => {
  history.replaceState(null, "", "/#/overview");
  data.diagnostic = {
    state: "setup",
    verified: false,
    checks: [
      {
        id: "gpu",
        name: "NVIDIA graphics",
        state: "ready",
        detail: "NVIDIA Test GPU, 8192 MiB, driver-1, uuid-test",
      },
      {
        id: "colmap",
        name: "Camera reconstruction",
        state: "ready",
        detail: "COLMAP",
      },
      {
        id: "training",
        name: "Python training environment",
        state: "missing",
        detail: "Not installed",
      },
      {
        id: "compiler",
        name: "CUDA compiler",
        state: "missing",
        detail: "Not installed",
      },
    ],
  };
  render(<App />);
  expect(await screen.findByText("Python training environment")).toBeVisible();
  expect(screen.getByText("CUDA compiler")).toBeVisible();
  expect(screen.queryByText("Camera reconstruction")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "View all system checks" }));
  expect(await screen.findByText("Camera reconstruction")).toBeVisible();
});

it("shows damaged records while keeping healthy scenes usable", async () => {
  data.record_issues = [
    {
      kind: "scenes",
      path: "workspace/scenes/bad/record.json",
      message:
        "Cannot read workspace/scenes/bad/record.json. Restore this record from a backup; files were left in place.",
    },
  ];
  render(<App />);
  expect(
    await screen.findByText("Some workspace records need recovery."),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "Open Vase" })).toBeVisible();
  expect(
    screen.getByText(/Cannot read workspace\/scenes\/bad/),
  ).toBeInTheDocument();
});

it("recognizes a recovered background task and lets the user stop it", async () => {
  const taskId = "d".repeat(32);
  data.background = {
    id: taskId,
    kind: "setup",
    state: "running",
    stop_requested: false,
  };
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Stop background task" }),
  );
  expect(
    screen.getAllByText(
      "A supervised setup or GPU check is using this workspace.",
    ),
  ).toHaveLength(1);
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(`/background/${taskId}/stop`, {}),
  );
  expect(
    await screen.findByRole("button", { name: "Stopping…" }),
  ).toBeDisabled();
});

describe("run results", () => {
  const evaluation = {
    camera_report: {
      registered: 130,
      source_count: 131,
      points: 88647,
      mean_reprojection_error: 1.0188,
    },
    metrics: {
      results: { psnr: 27.1707, ssim: 0.8806, lpips: 0.2103 },
    },
    renders: ["eval_img_0000.png", "eval_img_0001.png"],
    export_ready: true,
  };
  const open = (status: string, stage = status) => {
    data.runs = [
      {
        id: runId,
        scene_id: sceneId,
        scene_name: "Vase",
        status,
        stage,
        completed: ["verify", "train"],
        settings: { steps: 7000, max_size: 1600 },
      },
    ];
    history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
    return render(<App />);
  };
  const metric = async (label: string) =>
    within((await screen.findByText(label, { selector: "dt" })).parentElement!);
  const precedes = (first: Element, second: Element) =>
    Boolean(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    );

  it("leads a completed run with metrics, comparison and actions", async () => {
    runDetail = evaluation;
    open("complete");
    for (const [label, value] of [
      ["PSNR", "27.17 dB"],
      ["SSIM", "0.881"],
      ["LPIPS", "0.210"],
      ["Cameras registered", "130/131"],
      ["Sparse 3D points", (88647).toLocaleString()],
      ["Reprojection error", "1.02 px"],
    ])
      expect((await metric(label)).getByText(value)).toBeVisible();
    const stages = screen.getByRole("heading", {
      name: "Reconstruction stages",
    });
    expect(precedes(screen.getByText("PSNR"), stages)).toBe(true);
    expect(precedes(screen.getByAltText("Rendered view 1"), stages)).toBe(true);
    expect(
      precedes(
        screen.getByRole("button", { name: "Start 3D viewer" }),
        screen.getByText("PSNR"),
      ),
    ).toBe(true);
    expect(screen.getByText("Verifying GPU execution")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Show stage log" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Download Gaussian PLY" }),
    ).toHaveAttribute("href", `/api/runs/${runId}/download/splat`);
    expect(
      screen.getByRole("link", { name: "Download run manifest" }),
    ).toHaveAttribute("href", `/api/runs/${runId}/download/manifest`);
  });

  it("labels both views and switches the comparison viewpoint", async () => {
    runDetail = evaluation;
    open("complete");
    const reference = await screen.findByAltText("Reference view 1");
    const rendered = screen.getByAltText("Rendered view 1");
    expect(screen.getByText("Reference")).toBeVisible();
    expect(screen.getByText("Rendered")).toBeVisible();
    expect(reference.getAttribute("src")).toBe(rendered.getAttribute("src"));
    fireEvent.change(
      screen.getByRole("combobox", { name: "Comparison viewpoint" }),
      { target: { value: "1" } },
    );
    for (const alt of ["Reference view 2", "Rendered view 2"])
      expect(screen.getByAltText(alt)).toHaveAttribute(
        "src",
        `/api/runs/${runId}/render/eval_img_0001.png`,
      );
  });

  it.each([
    ["absent", null],
    ["empty", { results: {} }],
    ["not numeric", { results: { psnr: null, ssim: "0.9", lpips: NaN } }],
  ])("marks %s evaluation data as not available", async (_name, metrics) => {
    runDetail = { metrics };
    open("complete");
    for (const label of [
      "PSNR",
      "SSIM",
      "LPIPS",
      "Cameras registered",
      "Sparse 3D points",
      "Reprojection error",
    ])
      expect((await metric(label)).getByText("Not available")).toBeVisible();
    expect(
      screen.getByText("No comparison images are available for this run."),
    ).toBeVisible();
    expect(screen.queryByRole("img", { name: /view/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Download Gaussian PLY" }),
    ).not.toBeInTheDocument();
  });

  it("shows the metrics that exist when others are missing", async () => {
    runDetail = { metrics: { results: { psnr: 0, lpips: 0.25 } } };
    open("complete");
    expect((await metric("PSNR")).getByText("0.00 dB")).toBeVisible();
    expect((await metric("LPIPS")).getByText("0.250")).toBeVisible();
    expect((await metric("SSIM")).getByText("Not available")).toBeVisible();
  });

  it.each([
    ["queued", "In the queue"],
    ["running", "Reconstructing"],
    ["failed", "Reconstruction failed"],
    ["interrupted", "Reconstruction interrupted"],
    ["cancelled", "Cancelled before it started"],
  ])("keeps the stage-first layout for a %s run", async (status, title) => {
    runDetail = { camera_report: evaluation.camera_report };
    open(status, "train");
    const stages = await screen.findByRole("list", { name: "Pipeline stages" });
    expect(precedes(stages, screen.getByText("Cameras registered"))).toBe(true);
    const heading = screen.getByRole("heading", { name: title });
    expect(precedes(heading, stages)).toBe(true);
    expect(screen.queryByText("SSIM")).not.toBeInTheDocument();
    const action = ["queued", "running"].includes(status)
      ? "Stop safely"
      : "Resume run";
    const button = screen.getByRole("button", { name: action });
    expect(precedes(button, stages)).toBe(true);
  });

  it("keeps image quality apart from camera estimation", async () => {
    runDetail = evaluation;
    open("complete");
    const group = async (name: string) =>
      within(
        (await screen.findByRole("heading", { name })).parentElement!,
      ).getAllByRole("term");
    expect((await group("Image quality")).map((e) => e.textContent)).toEqual([
      "PSNR",
      "SSIM",
      "LPIPS",
    ]);
    expect(
      (await group("Camera estimation")).map((e) => e.textContent),
    ).toEqual(["Cameras registered", "Sparse 3D points", "Reprojection error"]);
  });

  it("shows the partial results an unfinished run actually wrote", async () => {
    // Export can fail after evaluation and rendering have finished.
    runDetail = {
      camera_report: { registered: 3 },
      metrics: { results: { psnr: 21.5 } },
      renders: ["eval_img_0000.png"],
    };
    open("failed", "export");
    expect((await metric("PSNR")).getByText("21.50 dB")).toBeVisible();
    expect((await metric("SSIM")).getByText("Not available")).toBeVisible();
    expect(
      (await metric("Cameras registered")).getByText("Not available"),
    ).toBeVisible();
    expect(screen.getByAltText("Reference view 1")).toBeVisible();
    expect(screen.getByAltText("Rendered view 1")).toBeVisible();
  });

  it("leaves out statistics an unfinished run has not written", async () => {
    open("running", "train");
    await screen.findByRole("list", { name: "Pipeline stages" });
    expect(
      screen.queryByRole("region", { name: "Reconstruction metrics" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /view/ })).not.toBeInTheDocument();
  });
});

describe("scene workspace", () => {
  const photos = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: String(i + 1).padStart(32, "0"),
      name: `shot-${i + 1}.jpg`,
      width: 80,
      height: 60,
      bytes: 1,
    }));
  const run = (index: number, status: string) => ({
    id: String(index).padStart(32, "f"),
    scene_id: sceneId,
    scene_name: "Vase",
    status,
    stage: status === "complete" ? "complete" : "train",
    completed: [],
    created: `2026-01-0${index}T00:00:00Z`,
    settings: { steps: index * 1000, max_size: 1600 },
  });
  const open = (count: number) => {
    data.scenes[0].images = photos(count);
    history.replaceState(null, "", `/#/scenes/${sceneId}`);
    return render(<App />);
  };
  const boxes = () => screen.queryAllByRole("checkbox");
  const startButton = () =>
    screen.getByRole("button", { name: "Start reconstruction" });
  const history_ = () =>
    within(screen.getByRole("region", { name: /Run history/ }));

  it("offers both import actions for an empty collection", async () => {
    open(0);
    await screen.findByRole("heading", { name: "Bring your photos together." });
    for (const name of ["Select photo folder", "Select photos"])
      expect(screen.getByRole("button", { name })).toBeEnabled();
    expect(screen.getByLabelText("Import photo folder")).toBeInTheDocument();
    expect(boxes()).toHaveLength(0);
    expect(
      screen.queryByRole("button", { name: /Show all/ }),
    ).not.toBeInTheDocument();
    expect(startButton()).toBeDisabled();
    expect(screen.getByText("0 photos · 0 reconstruction runs")).toBeVisible();
  });

  it.each([5, 12])("shows all %i photos without a toggle", async (count) => {
    open(count);
    await screen.findByRole("button", { name: "Select photos" });
    expect(boxes()).toHaveLength(count);
    expect(
      screen.getByText(new RegExp(`Showing ${count} of ${count} photos`)),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Show all/ }),
    ).not.toBeInTheDocument();
  });

  it("previews a large collection and expands and collapses it", async () => {
    open(131);
    const show = await screen.findByRole("button", {
      name: "Show all 131 photos",
    });
    expect(boxes()).toHaveLength(12);
    expect(show).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByText(
        /131 selected for the next run\. Showing 12 of 131 photos; 119 selected not shown here/,
      ),
    ).toBeVisible();
    fireEvent.click(show);
    expect(boxes()).toHaveLength(131);
    expect(screen.getByText(/Showing 131 of 131 photos\./)).toBeVisible();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Show fewer photos" })[1],
    );
    expect(boxes()).toHaveLength(12);
  });

  it("sends hidden selected photos and settings to reconstruction", async () => {
    data.diagnostic.verified = true;
    const base = mockApi.getMockImplementation()!;
    mockApi.mockImplementation(async (path, body: any, method) => {
      if (path === `/scenes/${sceneId}/runs`) {
        data.runs = [{ ...run(1, "queued"), id: runId }];
        return data.runs[0];
      }
      return base(path, body, method);
    });
    open(131);
    fireEvent.click(
      await screen.findByRole("button", { name: "Show all 131 photos" }),
    );
    fireEvent.click(boxes()[130]);
    fireEvent.click(
      screen.getAllByRole("button", { name: "Show fewer photos" })[0],
    );
    fireEvent.click(boxes()[0]);
    expect(screen.getByText(/129 selected for the next run/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Detailed run/ }));
    fireEvent.click(startButton());
    await waitFor(() => expect(location.hash).toContain(runId));
    const sent = mockApi.mock.calls.find(
      ([path]) => path === `/scenes/${sceneId}/runs`,
    )![1] as any;
    expect(sent).toMatchObject({
      preset: "balanced",
      steps: 30000,
      max_size: 1600,
      matching: "exhaustive",
      camera_mode: "auto",
    });
    expect(sent.image_ids).toEqual(
      photos(130)
        .slice(1)
        .map((photo) => photo.id),
    );
  });

  it.each([
    ["a requested stop", "interrupted", true, "Stopped by you"],
    ["an unexpected interruption", "interrupted", false, "Interrupted"],
    ["a pipeline failure", "failed", false, "Failed"],
    ["a failure after a stop request", "failed", true, "Failed"],
    ["a run that is still stopping", "running", true, "Reconstructing"],
    ["a run that finished anyway", "complete", true, "Ready to explore"],
  ])("labels %s in the history", async (_, status, requested, label) => {
    data.runs = [{ ...run(1, status), cancel_requested: requested }];
    open(20);
    await screen.findByRole("heading", { name: /Run history/ });
    const row = history_().getByRole("button", { name: /steps/ });
    expect(within(row).getByText(label, { exact: true })).toBeVisible();
    expect(row).not.toHaveTextContent(/resum/i);
    fireEvent.click(row);
    expect(location.hash).toBe(runLink(sceneId, run(1, status).id));
  });

  it("keeps the readiness rules for starting", async () => {
    data.diagnostic.verified = true;
    open(20);
    await screen.findByRole("button", { name: "Show all 20 photos" });
    expect(startButton()).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Deselect all" }));
    expect(boxes().some((box) => (box as HTMLInputElement).checked)).toBe(
      false,
    );
    expect(startButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(startButton()).toBeEnabled();
  });

  it("distinguishes run states and opens a completed result", async () => {
    data.runs = [
      run(5, "running"),
      run(4, "failed"),
      run(3, "interrupted"),
      run(2, "cancelled"),
      run(1, "complete"),
    ];
    open(131);
    await screen.findByRole("button", { name: "Show all 5 runs" });
    // The newest three, plus the older completed run.
    const rows = () => history_().getAllByRole("button", { name: /steps/ });
    expect(rows()).toHaveLength(4);
    for (const label of [
      "Reconstructing",
      "Failed",
      "Interrupted",
      "Ready to explore",
    ])
      expect(history_().getByText(label)).toBeVisible();
    expect(rows().map((row) => row.className)).toEqual([
      "run-row run-running",
      "run-row run-failed",
      "run-row run-interrupted",
      "run-row run-complete",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Show all 5 runs" }));
    expect(rows()).toHaveLength(5);
    expect(history_().getByText("Cancelled")).toBeVisible();
    fireEvent.click(history_().getByRole("button", { name: /View results/ }));
    expect(location.hash).toBe(runLink(sceneId, run(1, "complete").id));
  });
});

describe("import feedback", () => {
  const importFiles = async (respond: () => unknown) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => respond()),
    );
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Import individual photos"), {
      target: { files: [new File(["a"], "a.jpg"), new File(["b"], "b.jpg")] },
    });
  };
  const reply = (imported: number, errors: string[]) => () => ({
    ok: true,
    json: async () => ({ imported: Array(imported).fill({}), errors }),
  });
  beforeEach(() => history.replaceState(null, "", `/#/scenes/${sceneId}`));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [reply(2, []), "Import complete: 2/2 files imported", "import-success"],
    [
      reply(1, ["b.jpg: damaged."]),
      "Import partly complete: 1/2 files imported",
      "import-warning",
    ],
    [
      reply(0, ["a.jpg: damaged.", "b.jpg: damaged."]),
      "Import failed: 0/2 files imported",
      "import-error",
    ],
  ])("labels the outcome: %#", async (respond, title, tone) => {
    await importFiles(respond);
    const banner = (await screen.findByText(title)).closest("[role=status]");
    expect(banner).toHaveClass(tone);
  });

  it("counts one problem file in the singular", async () => {
    await importFiles(reply(1, ["b.jpg: damaged."]));
    expect(await screen.findByText("1 file needs attention")).toBeVisible();
  });

  it.each([
    [
      () => {
        throw new TypeError("Failed to fetch");
      },
      /Cannot reach the local app/,
    ],
    [
      () => ({
        ok: false,
        json: async () => {
          throw new SyntaxError("Unexpected token I");
        },
      }),
      /could not process these files/,
    ],
  ])("replaces raw request errors: %#", async (respond, message) => {
    await importFiles(respond);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByText("Import failed: 0/2 files imported")).toBeVisible();
    expect(screen.queryByText(/Failed to fetch|Unexpected token/)).toBeNull();
    expect(screen.queryByText(/needs? attention/)).toBeNull();
  });
});

describe("labels and titles", () => {
  it("pluralizes zero, one and several", () => {
    expect([0, 1, 2].map((n) => plural(n, "saved run"))).toEqual([
      "0 saved runs",
      "1 saved run",
      "2 saved runs",
    ]);
  });

  it("uses singular labels in the delete dialog", async () => {
    data.scenes[0].images = [{ id: "1".repeat(32), name: "one.jpg" }];
    data.runs = [
      {
        id: runId,
        scene_id: sceneId,
        status: "complete",
        stage: "complete",
        completed: [],
        created: "2026-01-01T00:00:00Z",
        settings: { steps: 7000, max_size: 1600 },
      },
    ];
    history.replaceState(null, "", `/#/scenes/${sceneId}`);
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete scene" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "1 imported photo · 1 saved run",
    );
    expect(screen.getByRole("dialog")).not.toHaveTextContent("1 saved runs");
  });

  it("titles each kind of page without naming the scene", async () => {
    history.replaceState(null, "", "/#/overview");
    render(<App />);
    for (const [hash, name] of [
      ["#/overview", "Overview"],
      ["#/scenes", "My Scenes"],
      [`#/scenes/${sceneId}`, "Scene Workspace"],
      ["#/hardware", "Computer & Setup"],
      ["#/storage", "Storage"],
      ["#/trash", "Trash"],
      ["#/help", "How It Works"],
      [`#/scenes/${"f".repeat(32)}`, "Page Not Found"],
    ]) {
      window.location.hash = hash;
      await waitFor(() =>
        expect(document.title).toBe(`${name} — Photo to Splat`),
      );
      expect(document.title).not.toContain("Vase");
    }
  });

  it("separates finished results from other run pages", () => {
    const route = readRoute(runLink(sceneId, runId));
    expect(pageTitle(route, false, true)).toBe(
      "Reconstruction Results — Photo to Splat",
    );
    expect(pageTitle(route, false, false)).toBe(
      "Reconstruction Run — Photo to Splat",
    );
  });
});

describe("run configuration", () => {
  const open = (count = 20, diagnostic: object = { state: "ready" }) => {
    data.scenes[0].images = Array.from({ length: count }, (_, i) => ({
      id: String(i + 1).padStart(32, "0"),
      name: `shot-${i + 1}.jpg`,
      width: 80,
      height: 60,
      bytes: 1,
    }));
    data.diagnostic = { verified: true, checks: [], ...diagnostic };
    history.replaceState(null, "", `/#/scenes/${sceneId}`);
    return render(<App />);
  };
  const preset = (name: RegExp) => screen.getByRole("button", { name });
  const stepsField = () => screen.getByLabelText("Training steps");
  const setSteps = (value: string) =>
    fireEvent.change(stepsField(), { target: { value } });
  const startButton = () =>
    screen.getByRole("button", { name: "Start reconstruction" });
  const readiness = () =>
    screen.getByRole("region", { name: "Start readiness" });
  const loaded = () => screen.findByLabelText("Training steps");

  it("shows Custom for other step counts and returns to presets", async () => {
    open();
    await loaded();
    expect(preset(/Quick preview/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Custom")).toBeNull();
    setSteps("4321");
    expect(preset(/Quick preview/)).toHaveAttribute("aria-pressed", "false");
    expect(preset(/Detailed run/)).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("4,321 steps · set by you")).toBeVisible();
    fireEvent.click(preset(/Detailed run/));
    expect(stepsField()).toHaveValue(30000);
    expect(screen.queryByText("Custom")).toBeNull();
    setSteps("7000");
    expect(preset(/Quick preview/)).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the preset when only other settings change", async () => {
    open();
    await loaded();
    fireEvent.change(screen.getByLabelText("Maximum working image edge"), {
      target: { value: "2400" },
    });
    fireEvent.change(screen.getByLabelText("Photo matching"), {
      target: { value: "sequential" },
    });
    fireEvent.change(screen.getByLabelText("Camera calibration"), {
      target: { value: "per-image" },
    });
    expect(preset(/Quick preview/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Selected settings")).toHaveTextContent(
      "7,000 steps · 2400 px · Capture order · Camera per photo",
    );
    expect(screen.getByLabelText("Photo matching")).toHaveAccessibleDescription(
      /filename order/,
    );
  });

  it("submits custom settings labelled as custom and keeps the draft", async () => {
    const base = mockApi.getMockImplementation()!;
    mockApi.mockImplementation(async (path, body: any, method) => {
      if (path === `/scenes/${sceneId}/runs`)
        throw new Error("Not started in this test.");
      return base(path, body, method);
    });
    const view = open();
    await loaded();
    setSteps("4321");
    view.unmount();
    render(<App />);
    await loaded();
    expect(stepsField()).toHaveValue(4321);
    expect(screen.getByText("Custom")).toBeVisible();
    fireEvent.click(startButton());
    await waitFor(() =>
      expect(
        mockApi.mock.calls.find(
          ([path]) => path === `/scenes/${sceneId}/runs`,
        )?.[1],
      ).toMatchObject({ preset: "custom", steps: 4321, max_size: 1600 }),
    );
  });

  it.each(["", "99", "100001", "150.5"])(
    "blocks an invalid step count: %s",
    async (value) => {
      open();
      await loaded();
      setSteps(value);
      expect(stepsField()).toHaveAttribute("aria-invalid", "true");
      expect(readiness()).toHaveTextContent("from 100 to 100,000");
      expect(startButton()).toBeDisabled();
      setSteps("100");
      expect(startButton()).toBeEnabled();
    },
  );

  it.each([
    [8, { state: "ready" }, "This scene has 8."],
    [
      20,
      {
        state: "setup",
        verified: false,
        checks: [{ id: "colmap", name: "COLMAP", state: "missing" }],
      },
      "Set up the reconstruction tools: COLMAP.",
    ],
    [20, { state: "verify", verified: false }, "Verify your GPU"],
    [20, { state: "unsupported", verified: false }, "no supported GPU route"],
    [501, { state: "ready" }, "up to 500 photos"],
  ])("explains what blocks starting: %#", async (count, diagnostic, text) => {
    open(count, diagnostic);
    await loaded();
    expect(readiness()).toHaveTextContent("Before you can start");
    expect(readiness()).toHaveTextContent(text);
    expect(startButton()).toBeDisabled();
    expect(startButton()).toHaveAttribute("aria-describedby", "run-readiness");
  });

  it("counts the selection and confirms when ready", async () => {
    open(12);
    await loaded();
    expect(readiness()).toHaveTextContent("Ready to start with 12 photos");
    expect(startButton()).toBeEnabled();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(readiness()).toHaveTextContent("11 photos selected.");
    expect(startButton()).toBeDisabled();
  });

  it("opens setup and keeps the draft on the way back", async () => {
    open(20, { state: "verify", verified: false });
    await loaded();
    setSteps("4321");
    fireEvent.click(screen.getByRole("button", { name: "Check my setup" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Open computer settings" }),
    );
    await waitFor(() => expect(location.hash).toBe("#/hardware"));
    window.location.hash = `#/scenes/${sceneId}`;
    await loaded();
    expect(stepsField()).toHaveValue(4321);
    expect(mockApi).not.toHaveBeenCalledWith(
      "/diagnostics?verify=true",
      expect.anything(),
    );
  });

  it("separates space problems from space warnings", async () => {
    let free = 2 * 1024 ** 3;
    const base = mockApi.getMockImplementation()!;
    mockApi.mockImplementation(async (path, body: any, method) =>
      path.endsWith("/estimate")
        ? {
            working_low_bytes: 1024 ** 3,
            working_high_bytes: 3 * 1024 ** 3,
            free_bytes: free,
          }
        : base(path, body, method),
    );
    const view = open();
    expect(await screen.findByText(/below the upper estimate/)).toBeVisible();
    expect(startButton()).toBeEnabled();
    view.unmount();
    free = 1024;
    render(<App />);
    expect(await screen.findByText(/Not enough free space/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Choose another drive" }),
    ).toHaveAttribute("href", "#/storage");
    expect(startButton()).toBeDisabled();
  });
});

describe("run states", () => {
  const stageList = [
    { id: "verify", label: "Verifying GPU execution" },
    { id: "features", label: "Finding visual features" },
    { id: "train", label: "Learning the Gaussian scene" },
  ];
  const open = (record: Record<string, unknown>) => {
    data.stages = stageList;
    data.runs = [
      {
        id: runId,
        scene_id: sceneId,
        scene_name: "Vase",
        status: "running",
        stage: "train",
        completed: ["verify", "features"],
        error: null,
        cancel_requested: false,
        settings: { steps: 7000, max_size: 1600 },
        ...record,
      },
    ];
    history.replaceState(null, "", `/${runLink(sceneId, runId)}`);
    return render(<App />);
  };
  const title = (name: string) => screen.findByRole("heading", { name });
  const stageRows = () =>
    within(screen.getByRole("list", { name: "Pipeline stages" })).getAllByRole(
      "listitem",
    );
  const fact = (term: string) =>
    screen.getByText(term, { selector: "dt" }).parentElement!;
  const posts = (path: string) =>
    mockApi.mock.calls.filter(([called]) => called === path);

  it("shows the active, completed and remaining stages of a running run", async () => {
    open({ stage: "features", completed: ["verify"] });
    await title("Reconstructing");
    const [done, current, waiting] = stageRows();
    expect(done).toHaveTextContent("Completed");
    expect(current).toHaveTextContent("Active now");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(waiting).toHaveTextContent("Not started");
    for (const row of [done, current, waiting])
      expect(row.querySelector("small")).not.toHaveClass("sr-only");
    expect(fact("Current stage")).toHaveClass("run-fact-lead");
    expect(fact("Completed stages")).not.toHaveClass("run-fact-lead");
    expect(fact("Current stage")).toHaveTextContent("stage 2 of 3");
    expect(fact("Completed stages")).toHaveTextContent("1 of 3 · 2 stages");
  });
  it("does not repeat the activity banner on the active run's own page", async () => {
    open({});
    await title("Reconstructing");
    expect(
      screen.queryByRole("link", { name: "View active run" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to scene" }));
    expect(
      await screen.findAllByRole("link", { name: "View active run" }),
    ).not.toHaveLength(0);
  });
  it("invents no progress when timing and counts are absent", async () => {
    open({});
    await title("Reconstructing");
    expect(screen.queryByText("Stage started")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+%|ETA|NaN|Invalid Date/);
    expect(
      screen.getByText(/does not receive a live step count/),
    ).toBeVisible();
  });
  it("shows the stage start time when the backend records it", async () => {
    open({ stage_started: new Date(Date.now() - 5 * 60_000).toISOString() });
    await title("Reconstructing");
    expect(fact("Stage started")).toHaveTextContent("5 min ago");
  });
  it("marks no stage active between stages", async () => {
    open({ stage: "features" });
    await title("Reconstructing");
    expect(fact("Current stage")).toHaveTextContent("Moving to the next stage");
    expect(screen.queryByText("Active now")).not.toBeInTheDocument();
  });
  it("explains a failure without paths or credentials up front", async () => {
    open({
      status: "failed",
      stopped_at: "2026-02-01T10:00:00Z",
      error:
        "Cannot open C:\\Users\\Some Person\\model.bin token=abc123secret\nRuntimeError: CUDA out of memory in /home/person/engine.py",
    });
    await title("Reconstruction failed");
    const reason = screen.getByRole("alert");
    expect(reason).toHaveTextContent("Cannot open [local path]");
    expect(reason).toHaveTextContent("ran out of memory");
    expect(reason.textContent).not.toMatch(/Some Person|abc123|\/home/);
    expect(fact("Failed during")).toHaveTextContent("Learning the Gaussian");
    expect(stageRows()[2]).toHaveTextContent("Failed here");
    expect(fact("Failed")).toBeVisible();
    const details = screen.getByText("Technical details").closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent("/home/person/engine.py");
    expect(details).not.toHaveTextContent("abc123secret");
    expect(
      screen.getByRole("link", { name: "Set up a new run" }),
    ).toHaveAttribute("href", `#/scenes/${sceneId}`);
  });
  it("says so when a failed run has no recorded diagnostics", async () => {
    open({ status: "failed", stage: "queued", completed: [] });
    await title("Reconstruction failed");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No failure reason was recorded",
    );
    expect(screen.queryByText("Technical details")).not.toBeInTheDocument();
    expect(screen.queryByText("Failed during")).not.toBeInTheDocument();
    expect(screen.queryByText("Failed", { selector: "dt" })).toBeNull();
  });
  it("presents an interruption as its own state and never resumes it", async () => {
    open({ status: "interrupted", error: "The application stopped." });
    await title("Reconstruction interrupted");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fact("Interrupted during")).toHaveTextContent("Learning");
    expect(fact("Last completed")).toHaveTextContent("Finding visual features");
    expect(stageRows()[2]).toHaveTextContent("Interrupted here");
    expect(screen.getByRole("button", { name: "Resume run" })).toBeEnabled();
    expect(posts(`/runs/${runId}/resume`)).toHaveLength(0);
  });
  it("explains why a run cannot be resumed", async () => {
    runDetail = { resume_blocked: "Restore this run's runtime settings." };
    open({ status: "failed" });
    await title("Reconstruction failed");
    expect(screen.getByRole("button", { name: "Resume run" })).toBeDisabled();
    expect(screen.getByText(/cannot be resumed now/)).toHaveTextContent(
      "Restore this run's runtime settings.",
    );
  });
  it("submits one stop request and follows stopping to stopped", async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation(async (path, body, method) => {
      if (path !== `/runs/${runId}/stop`) return original(path, body, method);
      data.runs[0].cancel_requested = true;
      return structuredClone(data.runs[0]);
    });
    open({});
    const stop = await screen.findByRole("button", { name: "Stop safely" });
    fireEvent.click(stop);
    fireEvent.click(stop);
    await title("Stopping…");
    expect(screen.getByRole("button", { name: "Stopping…" })).toBeDisabled();
    expect(stageRows()[2]).toHaveTextContent("Stopping");
    expect(posts(`/runs/${runId}/stop`)).toHaveLength(1);
    // The final state arrives by polling.
    Object.assign(data.runs[0], { status: "interrupted" });
    await screen.findByRole(
      "heading",
      { name: "Stopped at your request" },
      { timeout: 4000 },
    );
    expect(screen.getByRole("button", { name: "Resume run" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Stop/ }),
    ).not.toBeInTheDocument();
  }, 10000);
  it("shows the earlier-process wait while a previous worker is alive", async () => {
    open({ error: "A previous worker is still active." });
    await title("Waiting for an earlier process");
    expect(stageRows()[2]).toHaveTextContent("Waiting");
    expect(screen.getByRole("button", { name: "Stop safely" })).toBeEnabled();
  });
  it("reads a finished run's log once and keeps it redacted", async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation(async (path, body, method) =>
      path.startsWith(`/runs/${runId}/log`)
        ? { text: "line one password=hunter22" }
        : original(path, body, method),
    );
    open({ status: "failed" });
    fireEvent.click(
      await screen.findByRole("button", { name: "View failure log" }),
    );
    const output = await screen.findByLabelText("Stage log output");
    await waitFor(() => expect(output).toHaveTextContent("password=[hidden]"));
    await new Promise((resolve) => setTimeout(resolve, 2800));
    expect(posts(`/runs/${runId}/log?stage=train`)).toHaveLength(1);
  }, 10000);
});

describe("overview and scene library", () => {
  const photo = (n: number) => ({
    id: String(n).repeat(32),
    name: `photo_${n}.jpg`,
    width: 400,
    height: 600,
    bytes: 1000,
  });
  const run = (id: string, status: string, created: string) => ({
    id,
    scene_id: sceneId,
    scene_name: "Vase",
    status,
    stage: "train",
    completed: status === "complete" ? ["verify", "train"] : ["verify"],
    error: null,
    created,
    settings: { steps: 7000, max_size: 1600 },
  });
  const open = (hash: string) => history.replaceState(null, "", hash);

  it("guides a first visit and drops the guidance once a scene exists", async () => {
    open("/#/overview");
    data.scenes = [];
    const view = render(<App />);
    await screen.findByRole("button", { name: "Create your first scene" });
    expect(
      screen.getByRole("region", { name: "Getting started" }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /^Open / })).toBeNull();
    view.unmount();
    data.scenes = [
      { id: sceneId, name: "Vase", images: [], created: "2026-01-01" },
    ];
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "Add photos" }),
    ).toHaveAttribute("href", `#/scenes/${sceneId}`);
    expect(
      screen.queryByRole("region", { name: "Getting started" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Recent runs" })).toBeNull();
  });

  it("shows the saved render and keeps older results reachable after a failure", async () => {
    open("/#/overview");
    data.scenes[0].images = [photo(1), photo(2)];
    data.runs = [
      run("d".repeat(32), "failed", "2026-02-02"),
      run(runId, "complete", "2026-02-01"),
    ];
    runDetail = { renders: ["view_0.png"] };
    render(<App />);
    expect(await screen.findByAltText("Rendered view of Vase")).toHaveAttribute(
      "src",
      `/api/runs/${runId}/render/view_0.png`,
    );
    expect(screen.getByRole("link", { name: "View results" })).toHaveAttribute(
      "href",
      runLink(sceneId, runId),
    );
    expect(screen.getByRole("heading", { name: "Recent runs" })).toBeVisible();
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
  });

  it("describes each card and keeps photos when results cannot be read", async () => {
    data.scenes = [
      { id: sceneId, name: "Vase", images: [photo(1)], created: "2026-01-01" },
      { id: "e".repeat(32), name: "Arch", images: [], created: "2025-12-31" },
    ];
    data.runs = [run(runId, "complete", "2026-02-01")];
    failRun = true;
    render(<App />);
    const vase = await screen.findByRole("article", { name: "Vase" });
    expect(vase).toHaveTextContent("1 photo · 1 run");
    expect(vase).toHaveTextContent("Ready to explore");
    expect(vase.querySelector("img")).toHaveAttribute(
      "src",
      `/api/scenes/${sceneId}/thumb/${photo(1).id}`,
    );
    expect(
      screen.getByRole("link", { name: "View results for Vase" }),
    ).toHaveAttribute("href", runLink(sceneId, runId));
    const arch = screen.getByRole("article", { name: "Arch" });
    expect(arch).toHaveTextContent("0 photos · 0 runs");
    expect(arch).toHaveTextContent("Needs photos");
    const names = () =>
      screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"));
    expect(names()).toEqual(["Vase", "Arch"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Sort scenes" }), {
      target: { value: "name" },
    });
    expect(names()).toEqual(["Arch", "Vase"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search scenes" }), {
      target: { value: "va" },
    });
    expect(names()).toEqual(["Vase"]);
    expect(screen.getByText("1 of 2 scenes")).toBeVisible();
  });
});

describe("scene workspace", () => {
  const photo = (n: number) => ({
    id: String(n).padStart(32, "0"),
    name: `photo_${n}.jpg`,
    width: 400,
    height: 600,
    bytes: 1000,
  });
  const run = (id: string, status: string, created: string) => ({
    id,
    scene_id: sceneId,
    scene_name: "Vase",
    status,
    stage: "train",
    completed: status === "complete" ? ["verify", "train"] : ["verify"],
    error: null,
    created,
    settings: { steps: 7000, max_size: 1600 },
  });
  const open = () => {
    history.replaceState(null, "", `/#/scenes/${sceneId}`);
    render(<App />);
  };
  const detailRequests = () =>
    mockApi.mock.calls.filter(([path]) => path.startsWith("/runs/"));

  it("ties the preview and metrics to the completed run they came from", async () => {
    data.runs = [
      run("d".repeat(32), "failed", "2026-02-02"),
      run(runId, "complete", "2026-02-01"),
    ];
    runDetail = {
      renders: ["view_0.png"],
      metrics: { results: { psnr: 27.171, ssim: 0.8812 } },
      camera_report: { registered: 12, source_count: 14 },
    };
    open();
    const row = await screen.findByRole("button", { name: /PSNR/ });
    expect(row).toHaveTextContent("PSNR 27.17 dB");
    expect(row).toHaveTextContent("Cameras 12/14");
    expect(row).not.toHaveTextContent("LPIPS");
    expect(row).toHaveTextContent("Newer runs did not finish.");
    expect(row.querySelector("img")).toHaveAttribute(
      "src",
      `/api/runs/${runId}/render/view_0.png`,
    );
    expect(detailRequests()).toHaveLength(1);
  });

  it("asks for no run detail until a run has completed", async () => {
    data.runs = [run("d".repeat(32), "failed", "2026-02-02")];
    open();
    await screen.findByRole("button", { name: /1600px/ });
    expect(detailRequests()).toHaveLength(0);
  });

  it("marks excluded photos and keeps the selected count in the header", async () => {
    data.scenes[0].images = [photo(1), photo(2), photo(3)];
    open();
    expect(
      await screen.findByText("3 photos, 3 selected · 0 reconstruction runs"),
    ).toBeVisible();
    expect(screen.queryByText("Excluded")).toBeNull();
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(
      screen.getByText("3 photos, 2 selected · 0 reconstruction runs"),
    ).toBeVisible();
    expect(screen.getAllByText("Excluded")).toHaveLength(1);
  });
});

describe("supporting screens", () => {
  const openStorage = (state: string) => {
    data.diagnostic = {
      state: "attention",
      verified: false,
      free_bytes: 3 * 1024 ** 3,
      checks: [{ id: "storage", name: "Workspace storage", state }],
    };
    history.replaceState(null, "", "/#/storage");
    render(<App />);
  };

  it("warns about low space only when the backend reports it", async () => {
    openStorage("attention");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Low disk space.",
    );
    expect(screen.getByText("3.0 GiB free")).toBeVisible();
    expect(screen.getByText("C:\\UX test")).toBeVisible();
  });

  it("shows no space warning for a healthy workspace", async () => {
    openStorage("ready");
    await screen.findByText("3.0 GiB free");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains the pipeline in order and names who runs each step", async () => {
    history.replaceState(null, "", "/#/help");
    render(<App />);
    await screen.findByRole("heading", { name: "From photos to a scene" });
    const steps = screen
      .getAllByRole("listitem")
      .filter((item) => item.closest(".help-pipeline"))
      .map((item) => [
        within(item).getByRole("heading").textContent,
        item.querySelector(".help-by")!.textContent!.replace("Done by ", ""),
      ]);
    expect(steps).toEqual([
      ["Source photographs", "Photo to Splat"],
      ["Image preprocessing", "Photo to Splat"],
      ["Feature extraction and matching", "COLMAP"],
      ["Camera pose estimation", "COLMAP"],
      ["Gaussian Splatting optimization", "Nerfstudio Splatfacto"],
      ["Evaluation", "Nerfstudio"],
      ["Visualization and export", "Nerfstudio"],
    ]);
  });
});
