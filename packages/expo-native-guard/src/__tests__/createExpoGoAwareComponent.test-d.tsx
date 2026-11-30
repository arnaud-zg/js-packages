// Static layer: `vitest` type-checks this file, it never runs it.
/* eslint-disable @typescript-eslint/no-require-imports -- the documented require() form */
import type { ComponentType, FC } from "react";
import { describe, expectTypeOf, it } from "vitest";

import { createExpoGoAwareComponent } from "../createExpoGoAwareComponent";

type CameraViewProps = { facing: "front" | "back"; zoom?: number };

// What a `require()` loader returns.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- `require()` is typed `any`
declare const load: () => any;
declare const sharedPropsFallback: FC<CameraViewProps>;
declare const renamedPropFallback: FC<{ side: "front" | "back" }>;
type DriftedModule = typeof import("./fixtures/CameraView.drifted.expoGo");

describe("an Expo Go aware component checks its fallback against the native one", () => {
  it("given import() loaders, then callers get the native props", () => {
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native: () => import("./fixtures/CameraView"),
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<CameraViewProps>>();
  });

  it("given import() loaders, when the fallback has other props, then it is a type error", () => {
    createExpoGoAwareComponent("CameraView", {
      native: () => import("./fixtures/CameraView"),
      // @ts-expect-error the fallback does not take the native props
      expoGo: () => import("./fixtures/CameraView.drifted.expoGo"),
    });
  });

  it("given import() loaders, when the name is not an export of both modules, then it is a type error", () => {
    // @ts-expect-error "Camera" is not exported by the modules
    createExpoGoAwareComponent("Camera", {
      native: () => import("./fixtures/CameraView"),
      expoGo: () => import("./fixtures/CameraView.expoGo"),
    });
  });

  it("given require() loaders cast to their modules, then callers get the native props", () => {
    const CameraView = createExpoGoAwareComponent("CameraView", {
      native: () =>
        (require("./fixtures/CameraView") as typeof import("./fixtures/CameraView")).CameraView,
      expoGo: () =>
        (require("./fixtures/CameraView.expoGo") as typeof import("./fixtures/CameraView.expoGo"))
          .CameraView,
    });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<CameraViewProps>>();
  });

  it("given require() loaders cast to their modules, when the fallback has other props, then it is a type error", () => {
    createExpoGoAwareComponent("CameraView", {
      native: () =>
        (require("./fixtures/CameraView") as typeof import("./fixtures/CameraView")).CameraView,
      expoGo: () =>
        // @ts-expect-error the fallback does not take the native props
        (require("./fixtures/CameraView.drifted.expoGo") as DriftedModule).CameraView,
    });
  });

  it("given require() loaders and no props type, then callers may pass any object", () => {
    const CameraView = createExpoGoAwareComponent("CameraView", { native: load, expoGo: load });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<object>>();
  });

  it("given require() loaders and a props type, then callers get exactly those props", () => {
    const CameraView = createExpoGoAwareComponent<CameraViewProps>("CameraView", {
      native: load,
      expoGo: () => sharedPropsFallback,
    });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<CameraViewProps>>();
  });

  it("given require() loaders and a props type, when the fallback has other props, then it is a type error", () => {
    createExpoGoAwareComponent<CameraViewProps>("CameraView", {
      native: load,
      // @ts-expect-error the fallback does not take the props type
      expoGo: () => renamedPropFallback,
    });
  });
});
