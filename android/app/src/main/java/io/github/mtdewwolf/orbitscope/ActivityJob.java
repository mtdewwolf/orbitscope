package io.github.mtdewwolf.orbitscope;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

public class ActivityJob extends JobService {
    static final String[] SOURCES = {"kp", "flares", "gcn"};
    static final String CHANNEL = "observatory";
    private volatile Thread current;

    @Override public boolean onStartJob(JobParameters job) {
        if (job.getJobId() == ObservatoryAlerts.TEST) {
            if (ObservatoryAlerts.enabled(this)) {
                post("test", "Background alert test · No real event");
            }
            return false;
        }
        current = new Thread(() -> {
            StringBuilder failures = new StringBuilder();
            for (String key : SOURCES) {
                if (current != Thread.currentThread()) return;
                if (!job.getExtras().getBoolean(key)) continue;
                try {
                    check(key);
                } catch (Exception e) {
                    if (failures.length() > 0) failures.append(", ");
                    failures.append(key).append(e instanceof javax.net.ssl.SSLException
                            ? " (TLS failed, check device time)" : " (feed unavailable)");
                    Log.w("OrbitScope", "Unable to check " + key, e);
                }
            }
            if (current == Thread.currentThread()) {
                getSharedPreferences("activity", MODE_PRIVATE).edit()
                        .putString("failures", failures.toString())
                        .putLong("checked", System.currentTimeMillis()).apply();
                jobFinished(job, false);
            }
        });
        current.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (job.getJobId() == ObservatoryAlerts.TEST) return false;
        Thread old = current;
        current = null;
        if (old != null) old.interrupt();
        return false;
    }

    private void check(String key) throws Exception {
        boolean kp = key.equals("kp");
        boolean gcn = key.equals("gcn");
        String url = gcn ? "https://gcn.nasa.gov/circulars" :
                "https://services.swpc.noaa.gov/" + (kp ? "products/noaa-planetary-k-index.json" :
                "json/goes/primary/xray-flares-7-day.json");
        HttpURLConnection conn = (HttpURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        String raw;
        try (Scanner scanner = new Scanner(conn.getInputStream(), "UTF-8")) {
            raw = scanner.useDelimiter("\\A").next();
        } finally {
            conn.disconnect();
        }
        long id;
        String message;
        if (gcn) {
            Matcher report = Pattern.compile("\"circularId\":(\\d+),\"subject\"").matcher(raw);
            if (!report.find()) throw new IllegalArgumentException("No circular found");
            id = Long.parseLong(report.group(1));
            message = "New NASA GCN circular " + id;
        } else {
            JSONArray rows = new JSONArray(raw);
            if (rows.length() == 0 && !kp) return;
            JSONObject latest = rows.getJSONObject(rows.length() - 1);
            String utc = latest.getString(kp ? "time_tag" : "max_time");
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            id = fmt.parse(utc).getTime();
            long age = System.currentTimeMillis() - id;
            if (age < 0 || age > 21600000L) return;
            message = kp ? "Geomagnetic activity · Kp " + latest.getDouble("Kp")
                         : latest.getString("max_class") + " solar flare";
            if (kp && latest.getDouble("Kp") < 5) message = null;
        }
        if (Thread.currentThread() != current) return;
        SharedPreferences prefs = getSharedPreferences("activity", MODE_PRIVATE);
        long previous = prefs.getLong(key, 0);
        if (id <= previous) return;
        prefs.edit().putLong(key, id).apply();
        if (previous == 0 || message == null) return;
        post(key, message);
    }

    private void post(String key, String message) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Observatory alerts", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        nm.notify(key.hashCode(), new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_orbit).setContentTitle("OrbitScope")
                .setContentText(message).setContentIntent(open).setAutoCancel(true).build());
    }
}
