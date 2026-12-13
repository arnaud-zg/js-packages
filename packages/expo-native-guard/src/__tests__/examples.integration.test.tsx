import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mockIsRunningInExpoGo } from "./mockExpoGo";

// Renders examples/camera/index.ts, which loads camera/CameraView.tsx or camera/CameraView.expoGo.tsx.

beforeEach(() => {
  vi.resetModules();
});

describe("the camera example the docs show", () => {
  it("given examples/camera in a development build, when rendered, then the real camera shows, with no badge", async () => {
    mockIsRunningInExpoGo.mockReturnValue(false);
    const { CameraView } = await import("../../examples/camera");

    render(<CameraView facing="back" />);

    expect(await screen.findByTestId("native-camera")).toHaveTextContent("camera, back");
    expect(screen.queryByText("CameraView · Expo Go")).toBeNull();
  });

  it("given examples/camera in Expo Go, when rendered, then the placeholder shows under its badge and the native module never loads", async () => {
    mockIsRunningInExpoGo.mockReturnValue(true);
    const { CameraView } = await import("../../examples/camera");

    render(<CameraView facing="front" />);

    expect(await screen.findByTestId("camera-placeholder")).toHaveTextContent(
      "no camera in Expo Go (front)",
    );
    expect(screen.getByText("CameraView · Expo Go")).toBeTruthy();
    expect(screen.queryByTestId("native-camera")).toBeNull();
  });
});
