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
    static final String[] SOURCES = {
        "gcn", "supernova", "grb", "gw", "grace", "neutrino", "frb", "flares", "kp"
    };
    static final String CHANNEL = "observatory";
    private volatile Thread current;
    private String gcnCache;
    private long gcnCachedAt;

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

    private String fetch(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        try (Scanner scanner = new Scanner(conn.getInputStream(), "UTF-8")) {
            return scanner.useDelimiter("\\A").next();
        } finally {
            conn.disconnect();
        }
    }

    private static Pattern gcnFilter(String key) {
        switch (key) {
            case "supernova":
                return Pattern.compile("supernova|SN 20|kilonova|tidal disruption|\\bTDE\\b", Pattern.CASE_INSENSITIVE);
            case "grb":
                return Pattern.compile("GRB|gamma-ray burst", Pattern.CASE_INSENSITIVE);
            case "gw":
                return Pattern.compile("ligo|lvc|gw[0-9]|gravitational|kagra|virgo", Pattern.CASE_INSENSITIVE);
            case "neutrino":
                return Pattern.compile("icecube|neutrino|km3net", Pattern.CASE_INSENSITIVE);
            case "frb":
                return Pattern.compile("frb|fast radio burst|chime", Pattern.CASE_INSENSITIVE);
            default:
                return null;
        }
    }

    static final class GraceCandidate {
        final long created;
        final String message;

        GraceCandidate(long created, String message) {
            this.created = created;
            this.message = message;
        }
    }

    static long parseGraceTime(String raw) {
        if (raw == null) return -1L;
        String trimmed = raw.trim();
        Matcher m = Pattern.compile(
                "^(\\d{4}-\\d\\d-\\d\\d)[ T](\\d\\d:\\d\\d:\\d\\d)(?:\\.(\\d+))?(?:Z|\\s*UTC)?$",
                Pattern.CASE_INSENSITIVE).matcher(trimmed);
        if (!m.matches()) return -1L;
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            fmt.setLenient(false);
            long base = fmt.parse(m.group(1) + " " + m.group(2)).getTime();
            String frac = m.group(3);
            if (frac != null && !frac.isEmpty()) {
                String ms = (frac + "000").substring(0, 3);
                base += Long.parseLong(ms);
            }
            return base;
        } catch (Exception e) {
            return -1L;
        }
    }

    static GraceCandidate latestGraceCandidate(String raw, long now) throws Exception {
        JSONArray reports = new JSONObject(raw).optJSONArray("superevents");
        if (reports == null) return null;
        long latest = 0;
        String message = null;
        for (int i = 0; i < reports.length(); i++) {
            JSONObject row = reports.optJSONObject(i);
            if (row == null) continue;
            String id = row.optString("superevent_id");
            if (!"Production".equals(row.optString("category")) || !id.matches("S[0-9]{6}[a-z]+")) continue;
            JSONArray labelArray = row.optJSONArray("labels");
            if (labelArray == null) continue;
            String labels = labelArray.toString();
            if (labels.toUpperCase(Locale.US).contains("RETRACT")) continue;
            long created = parseGraceTime(row.optString("created", null));
            if (created > latest && created <= now) {
                latest = created;
                message = "GraceDB GW candidate " + id + (labels.contains("LOW_SIGNIF") ? " · low significance" : "");
            }
        }
        return latest > 0 ? new GraceCandidate(latest, message) : null;
    }

    static boolean shouldAlertGrace(long latest, long previous, long now) {
        return previous != 0 && latest > previous && now - latest <= 21600000L;
    }

    private void checkGrace() throws Exception {
        String raw = fetch("https://gracedb.ligo.org/api/superevents/?query=category%3A%20Production&count=20");
        long now = System.currentTimeMillis();
        GraceCandidate candidate = latestGraceCandidate(raw, now);
        if (current != Thread.currentThread() || candidate == null) return;
        SharedPreferences prefs = getSharedPreferences("activity", MODE_PRIVATE);
        long previous = prefs.getLong("grace", 0);
        if (candidate.created <= previous) return;
        prefs.edit().putLong("grace", candidate.created).apply();
        if (shouldAlertGrace(candidate.created, previous, now)) post("grace", candidate.message);
    }

    private void check(String key) throws Exception {
        if (key.equals("grace")) {
            checkGrace();
            return;
        }
        boolean kp = key.equals("kp");
        boolean flares = key.equals("flares");
        boolean gcn = !kp && !flares;
        String raw;
        if (gcn) {
            if (gcnCache == null || System.currentTimeMillis() - gcnCachedAt > 60000L) {
                gcnCache = fetch("https://gcn.nasa.gov/circulars");
                gcnCachedAt = System.currentTimeMillis();
            }
            raw = gcnCache;
        } else {
            raw = fetch("https://services.swpc.noaa.gov/" + (kp
                    ? "products/noaa-planetary-k-index.json"
                    : "json/goes/primary/xray-flares-7-day.json"));
        }
        long id;
        String message;
        if (gcn) {
            Matcher report = Pattern.compile(
                    "\"circularId\":(\\d+),\"subject\":\\[\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(raw);
            Pattern filter = gcnFilter(key);
            long best = 0;
            String title = null;
            while (report.find()) {
                long candidate = Long.parseLong(report.group(1));
                if (candidate <= best) continue;
                String subject;
                try {
                    subject = new JSONArray("[\"" + report.group(2) + "\"]").getString(0);
                } catch (Exception e) {
                    subject = report.group(2);
                }
                if (filter != null && !filter.matcher(subject).find()) continue;
                best = candidate;
                title = subject;
            }
            if (best == 0) return;
            id = best;
            message = key.equals("gcn") ? "New NASA GCN circular " + id
                    : title.length() > 110 ? title.substring(0, 107) + "…" : title;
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
