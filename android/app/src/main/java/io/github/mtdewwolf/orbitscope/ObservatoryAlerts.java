package io.github.mtdewwolf.orbitscope;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.os.PersistableBundle;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ObservatoryAlerts")
public class ObservatoryAlerts extends Plugin {
    private static final int JOB = 7845;

    static final int TEST = 7846;

    static boolean enabled(Context context) {
        return context.getSystemService(JobScheduler.class).getPendingJob(JOB) != null;
    }

    private boolean canNotify() {
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(ActivityJob.CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    @PluginMethod
    public void status(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences("activity", Context.MODE_PRIVATE);
        JSObject result = new JSObject();
        result.put("enabled", enabled(getContext()));
        result.put("allowed", canNotify());
        result.put("checked", prefs.getLong("checked", 0));
        result.put("failures", prefs.getString("failures", ""));
        call.resolve(result);
    }

    @PluginMethod
    public void testAlert(PluginCall call) {
        Context ctx = getContext();
        if (!enabled(ctx) || !canNotify()) {
            call.reject("Enable background alerts and Android notifications first.");
            return;
        }
        JobInfo test = new JobInfo.Builder(TEST, new ComponentName(ctx, ActivityJob.class))
                .setMinimumLatency(5000).setOverrideDeadline(15000).build();
        if (ctx.getSystemService(JobScheduler.class).schedule(test) != JobScheduler.RESULT_SUCCESS) {
            call.reject("Android could not schedule the test.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void configure(PluginCall call) {
        Context ctx = getContext();
        JobScheduler scheduler = ctx.getSystemService(JobScheduler.class);
        PersistableBundle settings = new PersistableBundle();
        for (String key : ActivityJob.SOURCES) {
            if (Boolean.TRUE.equals(call.getBoolean(key))) settings.putBoolean(key, true);
            else ctx.getSharedPreferences("activity", Context.MODE_PRIVATE).edit().remove(key).apply();
        }
        ctx.getSharedPreferences("activity", Context.MODE_PRIVATE).edit()
                .remove("checked").remove("failures").apply();
        if (settings.isEmpty()) {
            scheduler.cancel(TEST);
            scheduler.cancel(JOB);
        } else {
            JobInfo job = new JobInfo.Builder(JOB, new ComponentName(ctx, ActivityJob.class))
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(30 * 60 * 1000L)
                    .setExtras(settings)
                    .build();
            if (scheduler.schedule(job) != JobScheduler.RESULT_SUCCESS) {
                call.reject("Android could not schedule the alerts.");
                return;
            }
        }
        call.resolve();
    }
}
