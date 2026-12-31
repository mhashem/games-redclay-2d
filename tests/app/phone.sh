#!/usr/bin/env bash
# Starts the virtual phone called "phone" from nothing and waits until it is up. One that hangs is put down first.
set -u
adb="$ANDROID_HOME/platform-tools/adb"
if [ -f emulator.pid ]; then kill -9 "$(cat emulator.pid)" 2> /dev/null; pkill -9 -P "$(cat emulator.pid)" 2> /dev/null; "$adb" kill-server; rm -f "$ANDROID_AVD_HOME"/phone.avd/*.lock; sleep 3; fi
# Three of the machine's four cores: the fourth paints, for there is no graphics chip
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -wipe-data -cores 3 -gpu swiftshader -memory 4096 > emulator.log 2>&1 &
echo $! > emulator.pid
for _ in $(seq 120); do [ "$(timeout 10 "$adb" shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ] && exit 0; sleep 3; done
tail -60 emulator.log; "$adb" devices; exit 1
