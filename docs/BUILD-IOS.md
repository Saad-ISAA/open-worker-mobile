# Installing on iPhone without the App Store

There is no App Store or TestFlight build yet. You can build the app yourself and install it
on your own iPhone with a free Apple account.

## What you need

- A Mac with Xcode (from the App Store) and Node 22 or later.
- Your iPhone, a USB cable, and your Apple ID.

## Steps

1. Get the source and install its packages:

   ```sh
   git clone <this repository>
   cd open-worker-mobile
   npm install
   ```

2. Generate the iOS project and open it in Xcode:

   ```sh
   npx expo prebuild --platform ios
   open ios/*.xcworkspace
   ```

3. In Xcode, select the app target, open **Signing & Capabilities**, choose your personal
   team (add your Apple ID under Xcode → Settings → Accounts if needed), and change the
   **Bundle Identifier** to something unique, such as `org.openworkermobile.app.yourname`.
4. Connect the iPhone, select it as the run destination, set the scheme's build configuration
   to **Release** (Product → Scheme → Edit Scheme → Run), and press **Run**.
5. On the iPhone, trust your developer profile in Settings → General → VPN & Device
   Management, then open the app.

## Limits of a free account

Apps signed with a free account stop opening after 7 days. Connect the phone and press
**Run** again to renew. A paid Apple Developer account removes this limit and allows TestFlight.
