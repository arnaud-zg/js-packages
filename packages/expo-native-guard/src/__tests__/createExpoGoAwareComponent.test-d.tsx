// Static layer: `vitest` type-checks this file, it never runs it.
import type { ComponentType, FC } from "react";
import { describe, expectTypeOf, it } from "vitest";

import { createExpoGoAwareComponent } from "../createExpoGoAwareComponent";

type CameraViewProps = { facing: "front" | "back"; zoom?: number };

// What a `require()` loader returns.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- `require()` is typed `any`
declare const load: () => any;
declare const sharedPropsFallback: FC<CameraViewProps>;
declare const renamedPropFallback: FC<{ side: "front" | "back" }>;

describe("an Expo Go aware component shares one props type", () => {
  it("given no props type, then callers may pass any object", () => {
    const CameraView = createExpoGoAwareComponent("CameraView", { native: load, expoGo: load });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<object>>();
  });

  it("given the shared props type, then callers get exactly those props", () => {
    const CameraView = createExpoGoAwareComponent<CameraViewProps>("CameraView", {
      native: load,
      expoGo: () => sharedPropsFallback,
    });

    expectTypeOf(CameraView).toEqualTypeOf<ComponentType<CameraViewProps>>();
  });

  it("given the shared props type, when the fallback has other props, then it is a type error", () => {
    createExpoGoAwareComponent<CameraViewProps>("CameraView", {
      native: load,
      // @ts-expect-error the fallback does not take the shared props
      expoGo: () => renamedPropFallback,
    });
  });
});
