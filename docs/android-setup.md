# Phase 4: Android kiosk app

`/android` turns the old phone (Redmi Note 10, Android 12 / MIUI) into the frame. The app is called **Tulika OS**: it starts with a boot screen, then opens the frame. After setup it boots straight into `/frame`. Home, Back and Recents do nothing, the notification shade is blocked, and the screen stays on while it's charging.

The app holds only the frame URL plus the device token and exit PIN you give it over adb. No secrets are built into the APK.

## What you need

- The phone and its USB cable
- A computer with **adb** ([Android platform-tools](https://developer.android.com/tools/releases/platform-tools); on a Mac, `brew install android-platform-tools`)
- The APK: https://github.com/sayantann11/love-bday/releases/latest/download/tulika-os.apk (opens straight on the phone too). To set up without a computer, see [phone-setup.md](phone-setup.md).
- The device token from Phase 2 (the one in the pairing link)

## 1. Factory reset with no accounts

Android only allows a device owner when **no accounts** are on the phone.

1. Settings → About phone → Factory reset → Erase all data.
2. During setup, connect to the home Wi-Fi. **Skip** Google sign-in and **skip** Mi account sign-in.
3. Don't turn on Second space or Dual apps. They create extra users, which also blocks device owner.

## 2. Turn on USB debugging (MIUI)

1. Settings → About phone → tap **MIUI version** 7 times until it says you're a developer.
2. Settings → Additional settings → **Developer options**:
   - Turn on **USB debugging**.
   - Turn on **Install via USB** and **USB debugging (Security settings)**.

   MIUI only allows these two after you sign in to a Mi account (and sometimes with a SIM inserted). If it asks, sign in **for now**: you'll remove the account in step 4. If you'd rather not, see *Install without a Mi account* below.
3. Plug the phone in and accept the "Allow USB debugging?" prompt (tick *Always allow*).
4. On the computer: `adb devices` should list the phone as `device`.

## 3. Install the app

```sh
adb install -r tulika-os.apk
```

`INSTALL_FAILED_USER_RESTRICTED` means **Install via USB** is still off.

Before the phone locks, do these on the phone. Settings can't be reached once kiosk mode is on, except through the secret exit.

1. Settings → Apps → Manage apps → **Tulika OS**:
   - **Autostart**: on
   - **Battery saver**: No restrictions
2. Settings → Display → **Sleep**: the longest option. The app also keeps the screen on, and device owner sets "stay awake while charging".

## 4. Remove every account, then make the app device owner

1. If you signed in to a Mi account: Settings → Mi Account → **Sign out** (choose to remove the data from the phone).
2. Check that nothing is left. The output should contain no `Account {` lines:

   ```sh
   adb shell dumpsys account | grep -i "Account {"
   adb shell pm list users        # should only show user 0
   ```

3. Make the app device owner:

   ```sh
   adb shell dpm set-device-owner com.lovebday.frame/.AdminReceiver
   ```

   It prints `Success: Device owner set to package com.lovebday.frame`.

## 5. Pair the frame and set your PIN

Replace the two values with yours. Use 4 or more digits for the PIN; the default is `2580`, so change it.

```sh
adb shell am start -n com.lovebday.frame/.MainActivity \
  --es token <DEVICE_TOKEN> \
  --es pin <YOUR_PIN>
```

The frame opens, a toast says "Frame settings saved", and the phone locks into kiosk mode.

## 6. Lock it to this phone

Once the frame shows your photos:

1. Dashboard → **Devices**. The phone appears as "Tulika OS app 1.3.0".
2. Remove every other device (tokens you used in a browser for testing).
3. Press **Turn on app only**. From then on, only this app can load the frame, even if someone had a token.

For a fresh token just for the phone, use **Pair a new device** on the same page and run its `adb` command, then remove the old one.

## 7. Reboot test

`adb reboot`. The phone should come back straight into the frame, and Home, Back and Recents should do nothing.

You can turn off USB debugging afterwards. The kiosk keeps working, but you'll need USB debugging again for future `adb` commands.

## Tulika OS boot screen and Wi-Fi

- Every time the app starts (after a reboot, an update, or a crash), it shows a short boot log, then the Tulika OS logo, then fades into the frame. The log includes the real Wi-Fi network and the days until her birthday. It's skipped automatically after 12 s at most.
- **Wi-Fi without Android settings:** the frame's "Offline · tap to connect Wi-Fi" banner and the app's "Waiting for Wi-Fi" page open the built-in **Wi-Fi** screen. Pick a network, type the password, tap **Join**. It goes back to the photos once connected. *Other network…* handles hidden networks, and *Android Wi-Fi settings* opens the normal panel as a fallback.
- Joining directly needs device owner (step 4). Seeing the list of networks needs location permission. The app grants it to itself as device owner; if the list stays empty, run this once:

  ```sh
  adb shell pm grant com.lovebday.frame android.permission.ACCESS_FINE_LOCATION
  ```

  Also leave **Location** switched on in quick settings before you lock the phone.

## Secret exit (for you)

Hold your finger on the **top-left corner** for **5 seconds**, enter the PIN, then choose:

- **Open Android settings**: unlocks for 10 minutes (or until a reboot).
- **Reload the frame**
- **Remove kiosk mode**: gives up device owner, so the phone is a normal phone again.

## Updating the app

Version 1.2.0 adds the camera for the selfie screen. As device owner, the app grants itself camera access the first time she opens it, so there's no prompt.


Download the new APK from the link at the top (builds from 1.3.0 on install over each other as updates), then:

```sh
adb install -r tulika-os.apk
```

Device owner, token and PIN are kept. The app restarts into the frame.

## Removing device owner during development

- From the phone: secret exit → **Remove kiosk mode**.
- Or uninstall it completely. Device owner must be removed first, so use the menu above, then `adb uninstall com.lovebday.frame`.
- `adb shell dpm remove-active-admin com.lovebday.frame/.AdminReceiver` only works for test-only builds, so use the menu.

## Install without a Mi account

If you don't want a Mi account even for a moment:

1. Copy `app-debug.apk` to the phone over USB (File transfer mode).
2. Open it in the File Manager and allow installs from that app when asked.
3. Continue with step 4. `dpm` and `am start` normally work with just **USB debugging**. If `dpm` says `SecurityException`, MIUI also needs **USB debugging (Security settings)**, which does need the temporary Mi account.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Not allowed to set the device owner because there are already some accounts` | An account is still on the phone (Mi, Google, Xiaomi Cloud). Remove it, or factory reset and skip every sign-in. |
| `...already several users on the device` | Second space or Dual apps is on. Turn it off and remove the extra user with `adb shell pm remove-user <id>` from `pm list users`. |
| `Trying to set the device owner, but device owner is already set` | Already done. Skip to step 5. |
| The frame asks for pairing | Run the `am start ... --es token` command from step 5 again. |
| The offline page shows "Waiting for Wi-Fi" | Tap **Connect Wi-Fi**, pick the network and enter the password. It also retries every 15 s and as soon as Wi-Fi is back. |
| Wi-Fi screen shows no networks | Location is off or not granted: run the `pm grant` command above and turn Location on. *Other network…* works without the list. |
| "Couldn't add this network (not_device_owner)" | Device owner isn't set, so the app opens Android's Wi-Fi panel instead. |
| Home or Recents still work | Device owner isn't set. Check with `adb shell dpm list-owners`. |
| Screen turns off | Keep it charging, and check Battery saver is *No restrictions* for the app. |
| Debug the page | Debug builds allow `chrome://inspect` from a computer with the phone plugged in. |
