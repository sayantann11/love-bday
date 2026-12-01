#!/usr/bin/env bash
# Runs inside the Android emulator job (see .github/workflows/android-emulator.yml).
# The frame talks to a local Next.js + mock Supabase on the host (10.0.2.2:3055), never the real site.
set -u
OUT=android/e2e/out
APK=android/app/build/outputs/apk/debug/app-debug.apk
PKG=com.lovebday.frame
TOKEN=test-token-abcdefghijklmnopqrstuvwxyz
BASE=http://localhost:3055/frame  # adb reverse → the host; localhost is a secure origin (camera)
FAIL=0
mkdir -p "$OUT"

shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "screenshot $1"; }
check() { if eval "$2"; then echo "PASS: $1"; echo "PASS: $1" >> "$OUT/results.txt"; else echo "FAIL: $1"; echo "FAIL: $1" >> "$OUT/results.txt"; FAIL=1; fi; }
focused() { adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -2; }
open_url() { adb shell am start -n "$PKG/.MainActivity" --es url "'$1'" >/dev/null; }

adb wait-for-device
adb reverse tcp:3055 tcp:3055
adb shell getprop ro.build.version.release
adb logcat -c

echo "== install"
adb install -r "$APK"
check "app installed" "adb shell pm list packages | grep -q $PKG"

echo "== device owner"
adb shell dpm set-device-owner "$PKG/.AdminReceiver" | tee "$OUT/device-owner.txt"
check "device owner set" "adb shell dpm list-owners | grep -q $PKG"

echo "== pair and open the frame"
adb shell am start -n "$PKG/.MainActivity" --es token "$TOKEN" --es pin 2580 --es url "$BASE"
sleep 4; shot 01-boot-screen
sleep 26; shot 02-frame
focused | tee "$OUT/focus.txt"
check "frame app in front" "grep -q $PKG $OUT/focus.txt"

echo "== kiosk"
adb shell dumpsys activity activities | grep -i "LockTaskModeState" | head -1 | tee "$OUT/locktask.txt"
check "lock task mode on" "grep -qi 'LOCKED' $OUT/locktask.txt"
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell input keyevent KEYCODE_APP_SWITCH; sleep 3
adb shell input keyevent KEYCODE_BACK; sleep 3
shot 03-after-home-recents-back
focused > "$OUT/focus-after-keys.txt"
check "Home, Recents and Back don't leave the frame" "grep -q $PKG $OUT/focus-after-keys.txt"

echo "== live hug from Telegram (mock)"
curl -s "http://127.0.0.1:54321/mock/hug?kind=hug" >/dev/null
sleep 14; shot 04-live-hug

echo "== feature screens (demo mode)"
for d in apps surprise gift letters advent wishes quiz game scratch timeline question selfie; do
  open_url "$BASE?demo=$d"
  sleep 9; shot "demo-$d"
done
adb shell dumpsys package $PKG | grep "android.permission.CAMERA" | head -3
check "camera allowed for the selfie screen" "adb shell dumpsys package $PKG | grep -q 'android.permission.CAMERA: granted=true'"
adb logcat -d | grep -iE "chromium.*(Uncaught|console)" | tail -20 || true


echo "== reboot"
adb reboot
adb wait-for-device
for i in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ] && break; sleep 2; done
adb reverse tcp:3055 tcp:3055
sleep 30; shot 05-after-reboot
focused > "$OUT/focus-after-reboot.txt"
check "frame comes back after reboot" "grep -q $PKG $OUT/focus-after-reboot.txt"

adb logcat -d -v time > "$OUT/logcat.txt" 2>/dev/null || true
check "no app crash in logcat" "! grep -q 'FATAL EXCEPTION' $OUT/logcat.txt"
curl -s http://127.0.0.1:54321/mock/stats > "$OUT/mock-stats.json" || true

# This environment can't always download artifacts, so print a small contact sheet into the log too.
if command -v montage >/dev/null; then
  montage "$OUT"/0*.png "$OUT"/demo-*.png -tile 6x -geometry 240x533+2+2 -quality 70 "$OUT/sheet.jpg" 2>/dev/null &&
    { echo "SHEET-BEGIN"; base64 -w0 "$OUT/sheet.jpg"; echo; echo "SHEET-END"; }
fi

echo; cat "$OUT/results.txt"
exit $FAIL
