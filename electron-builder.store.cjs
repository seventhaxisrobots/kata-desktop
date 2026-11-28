// The Microsoft Store build: an MSIX (AppX) package that Microsoft signs after
// certification, so Windows shows no unknown-publisher warning.
// Run: npm run dist:store
//
// The identity is Partner Center's (Product management > Product identity) for the
// reserved name "Kata by Seventh Axis". It's public: every Store package carries it.
// The display name must match a name reserved in Partner Center exactly.

const pkg = require("./package.json");

const STORE = {
  identityName: "SeventhAxis.KatabySeventhAxis",
  publisher: "CN=D619E217-5C31-4297-BE17-B3F3CD20467D",
  publisherDisplayName: "Seventh Axis",
  displayName: "Kata by Seventh Axis",
};

module.exports = {
  ...pkg.build,
  win: { ...pkg.build.win, target: "appx" },
  appx: {
    ...STORE,
    applicationId: "Kata",
    // Electron 45 needs Windows 10 1809 or later; tested up to Windows 11 24H2.
    minVersion: "10.0.17763.0",
    maxVersionTested: "10.0.26100.0",
    backgroundColor: "#0b0d12",
    languages: ["en-US", "ms-MY", "zh-CN"],
    // Startup for Store apps is managed by Windows; the app turns its own option off there.
    addAutoLaunchExtension: false,
    artifactName: "Kata-${version}.${ext}",
  },
};
