// Where a baseline PNG lives. Both the Playwright config and the mode that shoots the mock read this one
// template, so the file a shot writes is exactly the file a spec reads back.
//
// {testDir} is e2e/, {arg} is the name a spec passes to toHaveScreenshot, {platform} is process.platform:
// the Playwright image runs linux, so only *-linux.png exists in git (the darwin ones are ignored).
export const SNAPSHOT_PATH_TEMPLATE = '{testDir}/__baselines__/{arg}-{platform}{ext}';
