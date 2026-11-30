import type { FC } from "react";
import { Text } from "react-native";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mockIsRunningInExpoGo } from "./mockExpoGo";

type StubProps = { label: string };

const Native: FC<StubProps> = ({ label }) => <Text testID="native">{label}</Text>;
const ExpoGo: FC<StubProps> = ({ label }) => <Text testID="expo-go">{label}</Text>;

describe("createExpoGoAwareComponent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("given the app is not running in Expo Go, when rendered, then it shows the native component with no indicator", async () => {
    mockIsRunningInExpoGo.mockReturnValue(false);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const Component = createExpoGoAwareComponent("Stub", {
      native: () => Native,
      expoGo: () => ExpoGo,
    });

    render(<Component label="hello" />);

    expect(screen.getByTestId("native")).toHaveTextContent("hello");
    expect(screen.queryByText("Stub · Expo Go")).toBeNull();
  });

  it("given the app is running in Expo Go, when rendered, then it shows the expoGo component wrapped with the indicator", async () => {
    mockIsRunningInExpoGo.mockReturnValue(true);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const Component = createExpoGoAwareComponent("Stub", {
      native: () => Native,
      expoGo: () => ExpoGo,
    });

    render(<Component label="hello" />);

    expect(screen.getByTestId("expo-go")).toHaveTextContent("hello");
    expect(screen.getByText("Stub · Expo Go")).toBeTruthy();
  });

  it("given import() loaders and the app is not running in Expo Go, when rendered, then it shows the native export of the module", async () => {
    mockIsRunningInExpoGo.mockReturnValue(false);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native: () => import("./fixtures/CameraView"),
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });

    render(<CameraView facing="back" />);

    expect(await screen.findByTestId("native")).toHaveTextContent("back");
    expect(screen.queryByText("CameraView · Expo Go")).toBeNull();
  });

  it("given import() loaders and the app is running in Expo Go, when rendered, then it shows the fallback export with the indicator", async () => {
    mockIsRunningInExpoGo.mockReturnValue(true);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native: () => import("./fixtures/CameraView"),
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });

    render(<CameraView facing="back" />);

    expect(await screen.findByTestId("expo-go")).toHaveTextContent("back");
    expect(screen.getByText("CameraView · Expo Go")).toBeTruthy();
  });

  it("given import() loaders and the app is running in Expo Go, when created, then the native module is never loaded", async () => {
    mockIsRunningInExpoGo.mockReturnValue(true);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const native = vi.fn(() => import("./fixtures/CameraView"));

    const CameraView = createExpoGoAwareComponent("CameraView", {
      native,
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });
    render(<CameraView facing="back" />);
    await screen.findByTestId("expo-go");

    expect(native).not.toHaveBeenCalled();
  });

  it("given import() loaders, when the native module fails to load, then it shows the fallback with the indicator instead of crashing", async () => {
    mockIsRunningInExpoGo.mockReturnValue(false);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native: (): Promise<typeof import("./fixtures/CameraView")> =>
        Promise.reject(new Error("Cannot find native module 'MyCamera'")),
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });

    render(<CameraView facing="back" />);

    expect(await screen.findByTestId("expo-go")).toHaveTextContent("back");
    expect(screen.getByText("CameraView · Expo Go")).toBeTruthy();
  });

  it("given import() loaders, when the component mounts twice, then the module is loaded once", async () => {
    mockIsRunningInExpoGo.mockReturnValue(false);
    const { createExpoGoAwareComponent } = await import("../createExpoGoAwareComponent");
    const native = vi.fn(() => import("./fixtures/CameraView"));
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native,
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });

    render(
      <>
        <CameraView facing="back" />
        <CameraView facing="front" />
      </>,
    );

    expect(await screen.findAllByTestId("native")).toHaveLength(2);
    expect(native).toHaveBeenCalledTimes(1);
  });
});
