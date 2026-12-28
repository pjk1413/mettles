import type { FixtureNetwork } from "./types";

export const fixtureDnsPorts = [4414, 4417] as const;
export const fixtureHttpPort = 4415;
export const fixtureHttpsPort = 4416;

export function fixtureOptions(ca: Buffer): FixtureNetwork {
  return {
    nameServers: fixtureDnsPorts.map(port => ({ address: "127.0.0.1", port })),
    httpPort: fixtureHttpPort,
    httpsPort: fixtureHttpsPort,
    ca,
    authoritativePorts: { "93.184.216.34": fixtureDnsPorts[0], "93.184.216.35": fixtureDnsPorts[1] },
  };
}
