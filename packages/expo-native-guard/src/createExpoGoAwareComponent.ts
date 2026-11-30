import type { ComponentType } from "react";
import { createElement, lazy, Suspense } from "react";

import { loadExpoGoAwareModule } from "./loadExpoGoAwareModule";
import { withExpoGoIndicator } from "./withExpoGoIndicator";

type PropsOf<T> = T extends ComponentType<infer P> ? P : never;

type Component = ComponentType<object>;
type Module = Partial<Record<string, Component>>;
// What a loader returns: a component from `require()`, or a module from `import()`.
type Loaded = Component | Promise<Module>;

const isImport = (loaded: Loaded): loaded is Promise<Module> => "then" in loaded;

const loadExport = async (
  name: string,
  loading: Promise<Module>,
  onFailure?: () => Component,
): Promise<{ default: Component }> => {
  try {
    const Export = (await loading)[name];
    if (!Export) throw new Error(`"${name}" is not exported by its module`);
    return { default: Export };
  } catch (error) {
    if (!onFailure) throw error;
    console.warn(`expo-native-guard: ${name} failed to load, its Expo Go fallback shows`, error);
    return { default: onFailure() };
  }
};

// One load per component, started at creation: renders wait on it, never start another.
const suspendUntilLoaded = (
  name: string,
  loading: Promise<Module>,
  onFailure?: () => Component,
): Component => {
  const loaded = loadExport(name, loading, onFailure);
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
  loaders: { native: () => Loaded; expoGo: () => Loaded },
): Component {
  const toComponent = (loaded: Loaded, onFailure?: () => Component) =>
    isImport(loaded) ? suspendUntilLoaded(name, loaded, onFailure) : loaded;
  const expoGo = () => withExpoGoIndicator(toComponent(loaders.expoGo()), name);

  return loadExpoGoAwareModule({
    native: () => toComponent(loaders.native(), expoGo),
    expoGo,
  });
}
