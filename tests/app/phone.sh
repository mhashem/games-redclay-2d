#!/usr/bin/env bash
# Starts the virtual phone called "phone" from nothing and waits until it is up. One that hangs is put down first.
set -u
adb="$ANDROID_HOME/platform-tools/adb"
if [ -f emulator.pid ]; then kill -9 "$(cat emulator.pid)" 2> /dev/null; pkill -9 -P "$(cat emulator.pid)" 2> /dev/null; "$adb" kill-server; rm -f "$ANDROID_AVD_HOME"/phone.avd/*.lock; sleep 3; fi
# Lavapipe paints for the chip that is not there; with swiftshader this phone froze in three drives of four.
# The machine paints too: leave it a core when it has more than two, and memory for itself
n=$(nproc); echo "cores: $n, memory: $(free -m | awk '/^Mem/ { print $2 " MB, free " $7 }')"
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -wipe-data -cores $((n > 2 ? n - 1 : 2)) -gpu lavapipe -memory 3072 > emulator.log 2>&1 &
echo $! > emulator.pid
up() { for _ in $(seq 120); do [ "$(timeout 10 "$adb" shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ] && return 0; sleep 3; done; tail -60 emulator.log; "$adb" devices; exit 1; }
up
# It paints some ten times slower than a real phone. Android has a setting for such phones: how much longer it waits before it says "isn't responding"
"$adb" root > /dev/null; timeout 30 "$adb" wait-for-device; "$adb" shell 'setprop ro.hw_timeout_multiplier 10; setprop sys.boot_completed 0; stop; start'; sleep 5; up
echo "patience: $("$adb" shell getprop ro.hw_timeout_multiplier)"
