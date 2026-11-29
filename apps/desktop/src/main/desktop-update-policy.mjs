import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Build-time switch for the in-app updater.
 *
 * Official builds update automatically. A personal build that carries local
 * changes can turn updates off so the official release never replaces it:
 * `bun run build:desktop:custom` stamps `"edgeeverAutoUpdate": false` into the
 * packaged app's package.json (electron-builder extraMetadata). At runtime,
 * EDGE_EVER_DISABLE_AUTO_UPDATE=1 also turns updates off.
 */
export const readPackagedAutoUpdateSetting = (appPath) => {
  try {
    const metadata = JSON.parse(readFileSync(join(appPath, "package.json"), "utf8"));
    return metadata?.edgeeverAutoUpdate !== false;
  } catch {
    return true;
  }
};

export const isDesktopAutoUpdateEnabled = ({
  isPackaged,
  env = {},
  packageAllowsUpdates = true,
}) => packageAllowsUpdates && isPackaged && env.EDGE_EVER_DISABLE_AUTO_UPDATE !== "1";
