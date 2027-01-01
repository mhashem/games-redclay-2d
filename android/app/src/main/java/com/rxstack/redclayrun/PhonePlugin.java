package com.rxstack.redclayrun;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the game asks of the phone and a web page cannot do. The other side is src/view/phone.ts. */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    private static final String KEY = "saved";
    private Vibrator vibrator;
    private SharedPreferences store;
    /** Of the type PowerManager.OnThermalStatusChangedListener, which Android 8 and 9 do not know. */
    private Object heat;

    @Override
    public void load() {
        Context c = getContext();
        store = c.getSharedPreferences("red-clay-run-2d", Context.MODE_PRIVATE);
        vibrator = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? ((VibratorManager) c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator()
            : (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (hasListeners("back")) notifyListeners("back", new JSObject());
                else getActivity().moveTaskToBack(true); // still loading
            }
        });
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PowerManager power = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            PowerManager.OnThermalStatusChangedListener listener = this::warm;
            power.addThermalStatusListener(c.getMainExecutor(), listener);
            heat = listener;
        }
    }

    /** A call, another app, the lock: the game pauses at once. The page alone hears of it late or, when it comes back quickly, never. */
    @Override
    protected void handleOnPause() {
        notifyListeners("away", new JSObject());
    }

    /** Otherwise the phone would keep calling, and holding on to, a game that is gone. */
    @Override
    protected void handleOnDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && heat != null) {
            PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            power.removeThermalStatusListener((PowerManager.OnThermalStatusChangedListener) heat);
            heat = null;
        }
    }

    /** A phone that gets hot slows itself down in jerks. The game steps back before that: 60 pictures a second are enough, and fewer pixels. */
    private void warm(int status) {
        boolean hot = status >= PowerManager.THERMAL_STATUS_MODERATE;
        WindowManager.LayoutParams at = getActivity().getWindow().getAttributes();
        at.preferredRefreshRate = hot ? 60 : 0;
        getActivity().getWindow().setAttributes(at);
        JSObject o = new JSObject();
        o.put("hot", hot);
        notifyListeners("heat", o, true);
    }

    /** One push of the motor: ms long, strength 0 to 1. */
    @PluginMethod
    public void pulse(PluginCall call) {
        int ms = Math.max(1, Math.min(400, call.getInt("ms", 20)));
        double strength = Math.max(0, Math.min(1, call.getDouble("strength", 0.5)));
        boolean fine = vibrator.hasAmplitudeControl();
        // A simple motor only knows on and off. There the weak ones would be as loud as the strong ones, so they are left out
        if (vibrator.hasVibrator() && strength > 0 && (fine || strength >= 0.35)) {
            VibrationEffect push = VibrationEffect.createOneShot(
                fine ? ms : Math.max(12, (int) (ms * strength)),
                fine ? Math.max(1, (int) Math.round(strength * 255)) : VibrationEffect.DEFAULT_AMPLITUDE
            );
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                vibrator.vibrate(push, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA));
            } else {
                vibrator.vibrate(push, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build());
            }
        }
        call.resolve();
    }

    /** Best results and choices. Kept with the app, not with the browser inside it, which the phone may clear. */
    @PluginMethod
    public void load(PluginCall call) {
        JSObject o = new JSObject();
        o.put("text", store.getString(KEY, ""));
        o.put("buzzes", vibrator.hasVibrator());
        o.put("test", (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        call.resolve(o);
    }

    @PluginMethod
    public void save(PluginCall call) {
        store.edit().putString(KEY, call.getString("text", "")).apply();
        call.resolve();
    }

    /** The screen stays on while somebody drives: a thumb held still on the gas is no touch. */
    @PluginMethod
    public void awake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** Back on the first screen: away like any other app, and still there on return. */
    @PluginMethod
    public void leave(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }
}
