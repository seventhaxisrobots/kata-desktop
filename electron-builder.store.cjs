// The Microsoft Store build: an MSIX (AppX) package that Microsoft signs after
// certification, so Windows shows no unknown-publisher warning.
// Run: npm run dist:store
//
// The identity comes from Partner Center (Product management > Product identity)
// once the name "Kata" is reserved there. Set these before building:
//   KATA_STORE_IDENTITY        Package/Identity/Name, e.g. 12345SeventhAxis.Kata
//   KATA_STORE_PUBLISHER       Package/Identity/Publisher, e.g. CN=1A2B3C4D-...
//   KATA_STORE_PUBLISHER_NAME  Package/Properties/PublisherDisplayName, e.g. Seventh Axis
// Without them the package builds for a local test only and the Store won't accept it.

const pkg = require("./package.json");

const identity = process.env.KATA_STORE_IDENTITY;
const publisher = process.env.KATA_STORE_PUBLISHER;
const publisherName = process.env.KATA_STORE_PUBLISHER_NAME ?? "Seventh Axis";
if (!identity || !publisher) {
  console.warn("KATA_STORE_IDENTITY or KATA_STORE_PUBLISHER isn't set: building a test package the Store won't accept.");
}

module.exports = {
  ...pkg.build,
  win: { ...pkg.build.win, target: "appx" },
  appx: {
    identityName: identity ?? "SeventhAxis.Kata.Test",
    publisher: publisher ?? "CN=Seventh Axis Test",
    publisherDisplayName: publisherName,
    applicationId: "Kata",
    displayName: "Kata",
    backgroundColor: "#0b0d12",
    languages: ["en-US", "ms-MY", "zh-CN"],
    // Startup for Store apps is managed by Windows; the app turns its own option off there.
    addAutoLaunchExtension: false,
    artifactName: "Kata-${version}.${ext}",
  },
};
