#!/usr/bin/env bash
# Starts the virtual phone called "phone" from nothing and waits until it is up. One that hangs is put down first.
set -u
adb="$ANDROID_HOME/platform-tools/adb"
if [ -f emulator.pid ]; then kill -9 "$(cat emulator.pid)" 2> /dev/null; pkill -9 -P "$(cat emulator.pid)" 2> /dev/null; "$adb" kill-server; rm -f "$ANDROID_AVD_HOME"/phone.avd/*.lock; sleep 3; fi
# The machine paints too, for there is no graphics chip: leave it a core when it has more than two, and memory for itself
n=$(nproc); echo "cores: $n, memory: $(free -m | awk '/^Mem/ { print $2 " MB, free " $7 }')"
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -wipe-data -cores $((n > 2 ? n - 1 : 2)) -gpu swiftshader -memory 3072 > emulator.log 2>&1 &
echo $! > emulator.pid
for _ in $(seq 120); do [ "$(timeout 10 "$adb" shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ] && exit 0; sleep 3; done
tail -60 emulator.log; "$adb" devices; exit 1
