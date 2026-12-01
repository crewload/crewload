// Where a baseline PNG lives. Both the Playwright config and the mode that shoots the mock read this one
// template and this one directory, so the file a shot writes is exactly the file a spec reads back, whatever the
// testDir of the config that runs is (the shot of the mock has its own testDir, e2e-mock/).
//
// {snapshotDir} is SNAPSHOT_DIR, {arg} is the name a spec passes to toHaveScreenshot, {platform} is process.platform:
// the Playwright image runs linux, so only *-linux.png exists in git (the darwin ones are ignored).
export const SNAPSHOT_DIR = './e2e';
export const SNAPSHOT_PATH_TEMPLATE = '{snapshotDir}/__baselines__/{arg}-{platform}{ext}';
