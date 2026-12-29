import { now } from "../providers";
import { purgeAlertLinks as purgeExpired } from "./repo";

export function purgeAlertLinks() {
  return purgeExpired(now());
}
