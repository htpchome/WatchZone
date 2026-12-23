import type { PtzCapability, PtzDirection, PtzProviderId } from "../api/ptz";
import type {
  HomeAssistantApi,
  HomeAssistantUnsubscribe,
} from "../core/home-assistant";

type HomeAssistantPtzProvider =
  typeof import("./home-assistant/ptz").HomeAssistantPtzProvider;

let homeAssistantProviderPromise:
  Promise<InstanceType<HomeAssistantPtzProvider>> | undefined;

function homeAssistantProvider(): Promise<
  InstanceType<HomeAssistantPtzProvider>
> {
  return (homeAssistantProviderPromise ??= import("./home-assistant/ptz").then(
    ({ HomeAssistantPtzProvider }) => new HomeAssistantPtzProvider(),
  ));
}

type FrigatePtzProvider = typeof import("./frigate/ptz").FrigatePtzProvider;
let frigateProviderPromise:
  Promise<InstanceType<FrigatePtzProvider>> | undefined;

function frigateProvider(): Promise<InstanceType<FrigatePtzProvider>> {
  return (frigateProviderPromise ??= import("./frigate/ptz").then(
    ({ FrigatePtzProvider }) => new FrigatePtzProvider(),
  ));
}

/** Provider-neutral PTZ entry used by the editor and PTZ component. */
export class PtzSourceResolver {
  public async capability(
    api: HomeAssistantApi,
    provider: PtzProviderId,
    entityId: string,
  ): Promise<PtzCapability> {
    return (await this._provider(provider)).capability(api, entityId);
  }

  public async start(
    api: HomeAssistantApi,
    provider: PtzProviderId,
    entityId: string,
    direction: PtzDirection,
    onFailure: () => void,
  ): Promise<HomeAssistantUnsubscribe> {
    return (await this._provider(provider)).start(
      api,
      entityId,
      direction,
      onFailure,
    );
  }

  public async recallPreset(
    api: HomeAssistantApi,
    provider: PtzProviderId,
    entityId: string,
    preset: string,
  ): Promise<void> {
    return (await this._provider(provider)).recallPreset(api, entityId, preset);
  }

  private _provider(
    provider: PtzProviderId,
  ): Promise<
    InstanceType<HomeAssistantPtzProvider> | InstanceType<FrigatePtzProvider>
  > {
    if (provider === "home_assistant") return homeAssistantProvider();
    return frigateProvider();
  }
}
