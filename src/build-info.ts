// The stub of the build stamp: `npm run build` overwrites dist/build-info.js with the day of the build (scripts/stamp-build.mjs).
// It looks nothing like a date, so a build that was not stamped shows at once in `crewload --version`.
export const BUILT = 'unstamped';
