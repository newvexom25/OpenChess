package com.openchess.app;

import android.app.Activity;
import android.content.SharedPreferences;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Android-only web bundle updater. Native code remains in the APK; only the Vite web bundle
 * is replaced. Bundles are downloaded over HTTPS, SHA-256 checked, safely extracted, and
 * activated with a one-launch rollback window.
 */
@CapacitorPlugin(name = "UpdateManager")
public class UpdateManagerPlugin extends Plugin {
    private static final String TAG = "OpenChessUpdater";
    private static final String PREFS = "OpenChessUpdates";
    private static final String MANIFEST_URL =
        "https://github.com/newvexom25/OpenChess/releases/latest/download/open-chess-update.json";
    private static final String EXPECTED_BUNDLE_URL =
        "https://github.com/newvexom25/OpenChess/releases/latest/download/open-chess-web-update.zip";
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final int MAX_BUNDLE_BYTES = 100 * 1024 * 1024;
    private static final long MAX_EXPANDED_BYTES = 220L * 1024L * 1024L;
    private static final int MAX_ENTRIES = 12000;

    @Override
    public void load() {
        super.load();
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        // A newly installed APK contains its own matching web bundle. Discard an OTA bundle
        // whenever the native APK version changes, because native/web APIs may have changed.
        String nativeVersion = getNativeVersion();
        String previousNativeVersion = prefs.getString("nativeVersion", "");
        if (!nativeVersion.equals(previousNativeVersion)) {
            prefs.edit().putString("nativeVersion", nativeVersion)
                .remove("activePath").remove("installedBundleVersion")
                .remove("previousPath").remove("previousBundleVersion")
                .putBoolean("awaitingConfirmation", false).apply();
        }
        // If the last activation never reached React's startup confirmation, restore the
        // previous known-good bundle before loading the WebView.
        if (prefs.getBoolean("awaitingConfirmation", false)) {
            String previous = prefs.getString("previousPath", "");
            String previousVersion = prefs.getString("previousBundleVersion", "");
            SharedPreferences.Editor edit = prefs.edit().putBoolean("awaitingConfirmation", false)
                .remove("previousPath").remove("previousBundleVersion");
            if (previous != null && !previous.isEmpty() && new File(previous, "index.html").isFile()) {
                edit.putString("activePath", previous);
                if (previousVersion != null && !previousVersion.isEmpty()) edit.putString("installedBundleVersion", previousVersion);
                else edit.remove("installedBundleVersion");
            } else {
                edit.remove("activePath").remove("installedBundleVersion");
            }
            edit.apply();
        }
        String active = prefs.getString("activePath", "");
        if (active != null && !active.isEmpty() && new File(active, "index.html").isFile()) {
            bridge.setServerBasePath(active);
        } else if (active != null && !active.isEmpty()) {
            prefs.edit().remove("activePath").apply();
        }
    }

    @PluginMethod
    public void checkForUpdate(PluginCall call) {
        String currentVersion = call.getString("currentVersion", "0.0.0");
        try {
            JSONObject manifest = readManifest();
            String version = manifest.getString("version");
            String bundleUrl = manifest.getString("bundleUrl");
            String sha256 = manifest.getString("sha256").toLowerCase(Locale.ROOT);
            String minNativeVersion = manifest.getString("minNativeVersion");
            if (!EXPECTED_BUNDLE_URL.equals(bundleUrl) || !sha256.matches("[a-f0-9]{64}")) {
                throw new IllegalArgumentException("Invalid update manifest");
            }
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
            String installedBundleVersion = prefs.getString("installedBundleVersion", currentVersion);
            String effectiveVersion = compareVersions(installedBundleVersion, currentVersion) > 0
                ? installedBundleVersion : currentVersion;
            JSObject result = new JSObject();
            boolean nativeCompatible = compareVersions(currentVersion, minNativeVersion) >= 0;
            boolean available = nativeCompatible && compareVersions(version, effectiveVersion) > 0;
            result.put("requiresApk", !nativeCompatible);
            result.put("available", available);
            if (available) {
                result.put("version", version);
                result.put("bundleUrl", bundleUrl);
                result.put("sha256", sha256);
            }
            call.resolve(result);
        } catch (Exception e) {
            Log.w(TAG, "Update check failed", e);
            call.reject("Unable to check for updates", e);
        }
    }

    @PluginMethod
    public void downloadAndApply(PluginCall call) {
        String version = call.getString("version");
        String bundleUrl = call.getString("bundleUrl");
        String expectedHash = call.getString("sha256");
        if (version == null || !version.matches("[0-9]+\\.[0-9]+\\.[0-9]+(?:-[A-Za-z0-9.-]+)?")
            || !EXPECTED_BUNDLE_URL.equals(bundleUrl) || expectedHash == null
            || !expectedHash.matches("(?i)[a-f0-9]{64}")) {
            call.reject("Invalid update details");
            return;
        }
        try {
            File root = new File(getContext().getFilesDir(), "openchess-updates");
            if (!root.exists() && !root.mkdirs()) throw new IllegalStateException("Cannot create update directory");
            File zip = new File(root, "bundle-" + version + ".zip");
            download(bundleUrl, zip);
            String actualHash = sha256(zip);
            if (!actualHash.equalsIgnoreCase(expectedHash)) {
                zip.delete();
                throw new SecurityException("Update bundle integrity check failed");
            }

            File target = new File(root, "bundle-" + version);
            deleteRecursively(target);
            if (!target.mkdirs()) throw new IllegalStateException("Cannot create update staging directory");
            extractSafely(zip, target);
            zip.delete();
            if (!new File(target, "index.html").isFile()) {
                deleteRecursively(target);
                throw new IllegalStateException("Update bundle is missing index.html");
            }

            SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
            String oldPath = prefs.getString("activePath", "");
            String oldVersion = prefs.getString("installedBundleVersion", "");
            prefs.edit()
                .putString("previousPath", oldPath == null ? "" : oldPath)
                .putString("previousBundleVersion", oldVersion == null ? "" : oldVersion)
                .putString("activePath", target.getAbsolutePath())
                .putString("installedBundleVersion", version)
                .putBoolean("awaitingConfirmation", true)
                .apply();

            // Switch the current WebView. If the new bundle fails to boot, load() rolls back
            // to the previous path on the next process launch.
            bridge.setServerBasePath(target.getAbsolutePath());
            call.resolve();
        } catch (Exception e) {
            Log.e(TAG, "Update installation failed", e);
            call.reject("Unable to install update; the current app has been kept", e);
        }
    }

    @PluginMethod
    public void confirmStartup(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        prefs.edit().putBoolean("awaitingConfirmation", false)
            .remove("previousPath").remove("previousBundleVersion").apply();
        call.resolve();
    }

    private String getNativeVersion() {
        try {
            return getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "0.0.0";
        }
    }

    private JSONObject readManifest() throws Exception {
        HttpURLConnection connection = openConnection(MANIFEST_URL);
        try {
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IllegalStateException("Update manifest request failed: " + connection.getResponseCode());
            }
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (out.size() + count > MAX_MANIFEST_BYTES) throw new IllegalStateException("Manifest too large");
                    out.write(buffer, 0, count);
                }
                return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            connection.disconnect();
        }
    }

    private void download(String address, File destination) throws Exception {
        HttpURLConnection connection = openConnection(address);
        try {
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IllegalStateException("Bundle request failed: " + connection.getResponseCode());
            }
            int declared = connection.getContentLength();
            if (declared > MAX_BUNDLE_BYTES) throw new IllegalStateException("Update bundle too large");
            try (InputStream in = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream raw = new FileOutputStream(destination);
                 BufferedOutputStream out = new BufferedOutputStream(raw)) {
                byte[] buffer = new byte[16384];
                int count;
                long total = 0;
                while ((count = in.read(buffer)) != -1) {
                    total += count;
                    if (total > MAX_BUNDLE_BYTES) throw new IllegalStateException("Update bundle too large");
                    out.write(buffer, 0, count);
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private HttpURLConnection openConnection(String address) throws Exception {
        URL url = new URL(address);
        if (!"https".equalsIgnoreCase(url.getProtocol()) || !"github.com".equalsIgnoreCase(url.getHost())) {
            throw new SecurityException("Only the official HTTPS release host is allowed");
        }
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("User-Agent", "OpenChess-Android-Updater");
        connection.setRequestProperty("Accept", "application/octet-stream, application/json");
        return connection;
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[16384];
            int count;
            while ((count = in.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return hex.toString();
    }

    private void extractSafely(File zipFile, File destination) throws Exception {
        String canonicalRoot = destination.getCanonicalPath() + File.separator;
        long expanded = 0;
        int entries = 0;
        try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            byte[] buffer = new byte[16384];
            while ((entry = zip.getNextEntry()) != null) {
                if (++entries > MAX_ENTRIES) throw new IllegalStateException("Too many update files");
                File output = new File(destination, entry.getName());
                String canonical = output.getCanonicalPath();
                if (!canonical.startsWith(canonicalRoot)) throw new SecurityException("Unsafe update archive path");
                if (entry.isDirectory()) {
                    if (!output.exists() && !output.mkdirs()) throw new IllegalStateException("Cannot create update directory");
                } else {
                    File parent = output.getParentFile();
                    if (parent != null && !parent.exists() && !parent.mkdirs()) {
                        throw new IllegalStateException("Cannot create update folder");
                    }
                    try (FileOutputStream out = new FileOutputStream(output)) {
                        int count;
                        while ((count = zip.read(buffer)) != -1) {
                            expanded += count;
                            if (expanded > MAX_EXPANDED_BYTES) throw new IllegalStateException("Expanded update too large");
                            out.write(buffer, 0, count);
                        }
                    }
                }
                zip.closeEntry();
            }
        }
    }

    private static int compareVersions(String left, String right) {
        String[] a = left.split("[-+]", 2)[0].split("\\.");
        String[] b = right.split("[-+]", 2)[0].split("\\.");
        for (int i = 0; i < 3; i++) {
            int av = i < a.length ? Integer.parseInt(a[i]) : 0;
            int bv = i < b.length ? Integer.parseInt(b[i]) : 0;
            if (av != bv) return Integer.compare(av, bv);
        }
        return left.compareTo(right);
    }

    private static void deleteRecursively(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) for (File child : children) deleteRecursively(child);
        }
        // Best effort: stale versions are harmless and remain private to the app.
        file.delete();
    }
}
