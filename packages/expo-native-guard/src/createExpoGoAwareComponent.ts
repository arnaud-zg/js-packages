import type { ComponentType } from "react";
import { createElement, lazy, Suspense } from "react";

import { loadExpoGoAwareModule } from "./loadExpoGoAwareModule";
import { withExpoGoIndicator } from "./withExpoGoIndicator";

type PropsOf<T> = T extends ComponentType<infer P> ? P : never;

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === "object" &&
  value !== null &&
  "then" in value &&
  typeof value.then === "function";

const isComponent = (value: unknown): value is ComponentType<object> =>
  typeof value === "function" || (typeof value === "object" && value !== null);

const hasExport = <K extends string>(module: unknown, name: K): module is Record<K, unknown> =>
  typeof module === "object" && module !== null && name in module;

// One load per component, started at creation: renders wait on it, never start another.
const suspendUntilLoaded = (
  name: string,
  loading: PromiseLike<unknown>,
  onFailure?: () => ComponentType<object>,
): ComponentType<object> => {
  const loaded = Promise.resolve(loading)
    .then((module) => {
      const Component = hasExport(module, name) ? module[name] : undefined;
      if (!isComponent(Component)) throw new Error(`"${name}" is not exported by its module`);
      return { default: Component };
    })
    .catch((error: unknown) => {
      if (!onFailure) throw error;
      console.warn(`expo-native-guard: ${name} failed to load, its Expo Go fallback shows`, error);
      return { default: onFailure() };
    });
  // Marks the rejection handled when nothing ever renders the component.
  loaded.catch(() => undefined);

  const Loaded = lazy(() => loaded);
  const Suspended = (props: object) =>
    createElement(Suspense, { fallback: null }, createElement(Loaded, props));
  Suspended.displayName = `ExpoGoAware(${name})`;

  return Suspended;
};

/** `require()` loaders: the component renders on the first frame. */
export function createExpoGoAwareComponent<P extends object>(
  name: string,
  loaders: { native: () => ComponentType<P>; expoGo: () => ComponentType<P> },
): ComponentType<P>;
/** `import()` loaders: typed from the modules, `name` picks the export, the fallback must take the native props. */
export function createExpoGoAwareComponent<
  K extends string,
  N extends Record<K, ComponentType<never>>,
  E extends Record<K, ComponentType<PropsOf<N[K]>>>,
>(
  name: K,
  loaders: { native: () => Promise<N>; expoGo: () => Promise<E> },
): ComponentType<PropsOf<N[K]>>;
// Mirrors createDatabaseBackedProvider(token, { postgres, sqlite }): auto-applies the indicator.
export function createExpoGoAwareComponent(
  name: string,
  loaders: { native: () => unknown; expoGo: () => unknown },
): ComponentType<object> {
  const toComponent = (loading: unknown, onFailure?: () => ComponentType<object>) => {
    if (isThenable(loading)) return suspendUntilLoaded(name, loading, onFailure);
    if (isComponent(loading)) return loading;
    throw new Error(`${name}: a loader returned neither a component nor an import()`);
  };
  const expoGo = () => withExpoGoIndicator(toComponent(loaders.expoGo()), name);

  return loadExpoGoAwareModule({
    native: () => toComponent(loaders.native(), expoGo),
    expoGo,
  });
}
