import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

import {
  docsDeployConfig,
  docsStackOutput,
  docsWebsiteProps,
} from "./site/src/deploy-config.ts";

export const Website = Cloudflare.Website.EffectUI(
  docsDeployConfig.websiteId,
  docsWebsiteProps(),
);

export default Alchemy.Stack(
  docsDeployConfig.stackName,
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const worker = yield* Website;
    return docsStackOutput(worker);
  }),
);
