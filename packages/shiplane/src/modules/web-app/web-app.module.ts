import type { DeliveryAdapter } from "../../ports/adapter.port";
import type { StaticHostingPort } from "../../ports/static-hosting.port";
import type { Named } from "../deliveryModule";
import type { ReleaseModule } from "../module";
import { deliveryModule, following } from "../deliveryModule";

/** A static site, built against the environment it ships to. */
export const webApp = ({
  name,
  releasePath,
  staticHosting,
}: Named & { staticHosting: DeliveryAdapter<StaticHostingPort> }): ReleaseModule =>
  following(deliveryModule("web-app", staticHosting, name), releasePath);
