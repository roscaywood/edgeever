# EdgeEver Custom (personal iPhone build)

A personal build of this iPhone app that installs **next to** the App Store
"EdgeEver" app (own bundle ID, name "EdgeEver Custom", URL scheme
`edgeever-custom://`). It talks to the same server you sign in to.

Defined by `project.custom.yml`, which includes `project.yml` unchanged and
only overrides identity/signing. The share extension and App Group are left
out (they need a paid Apple Developer account with registered IDs).

## One-time setup

1. Install Xcode from the Mac App Store, open it once, then
   `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`.
2. `brew install xcodegen`
3. Xcode → Settings → Accounts → add your Apple ID.
4. `cp Config/Custom/Signing.example.xcconfig Config/Custom/Signing.local.xcconfig`
   and set `EDGEEVER_CUSTOM_TEAM_ID` (Xcode → Settings → Accounts, or
   `bash Scripts/build-custom-device.sh --teams`) and a unique
   `EDGEEVER_CUSTOM_BUNDLE_ID` (e.g. `com.yourname.edgeever`).
5. iPhone: connect by USB, unlock, tap **Trust**, and turn on
   Settings › Privacy & Security › **Developer Mode**.

## Build and install

```sh
cd apps/ios
bash Scripts/build-custom-device.sh
```

First launch: Settings › General › VPN & Device Management → trust your Apple ID.

With a free Apple ID the app must be re-installed every 7 days (run the script
again with the phone connected). A paid Apple Developer Program membership
gives 1-year installs and TestFlight.
