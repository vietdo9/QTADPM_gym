package vn.nhiptap.v2;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Map;
import java.util.HashMap;

public final class MainActivity extends Activity {
    private static final String LOCAL_HOST = "mobile.nhiptap.local";
    private static final int REQUEST_VIDEO = 37;
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("css", "text/css");
        TYPES.put("mjs", "text/javascript");
        TYPES.put("js", "text/javascript");
        TYPES.put("webp", "image/webp");
        TYPES.put("wasm", "application/wasm");
        TYPES.put("task", "application/octet-stream");
    }

    private WebView browser;
    private PermissionRequest cameraRequest;

    private static boolean local(Uri address) {
        return "https".equals(address.getScheme()) && LOCAL_HOST.equals(address.getHost())
            && (address.getPort() == -1 || address.getPort() == 443);
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        browser = new WebView(this);
        browser.setBackgroundColor(0xff101916);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !local(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!local(uri)) return "https".equals(uri.getScheme()) ? null : notFound();
                String path = uri.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                if (!path.matches("/[A-Za-z0-9_./-]+") || path.contains("..")) return notFound();
                String suffix = path.substring(path.lastIndexOf('.') + 1);
                String type = TYPES.get(suffix);
                if (type == null) return notFound();
                try {
                    return new WebResourceResponse(type, type.startsWith("text/") ? "UTF-8" : null, 200, "OK",
                        Collections.singletonMap("X-Content-Type-Options", "nosniff"), getAssets().open("web" + path));
                } catch (IOException error) {
                    return notFound();
                }
            }
        });
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!local(request.getOrigin()) || resources.length != 1
                    || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]) || cameraRequest != null) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(resources);
                } else {
                    cameraRequest = request;
                    requestPermissions(new String[] {Manifest.permission.CAMERA}, REQUEST_VIDEO);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }
        });
        setContentView(browser);
        if (saved == null || browser.restoreState(saved) == null) browser.loadUrl("https://" + LOCAL_HOST + "/");
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != REQUEST_VIDEO || cameraRequest == null) return;
        PermissionRequest request = cameraRequest;
        cameraRequest = null;
        if (permissions.length > 0 && Manifest.permission.CAMERA.equals(permissions[0])
            && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else request.deny();
    }

    @Override protected void onStop() {
        PermissionRequest pending = cameraRequest;
        cameraRequest = null;
        if (pending != null) pending.deny();
        browser.evaluateJavascript("document.dispatchEvent(new Event('nhiptap:background'))", null);
        browser.onPause();
        super.onStop();
    }

    @Override protected void onStart() {
        super.onStart();
        if (browser != null) browser.onResume();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        browser.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        PermissionRequest pending = cameraRequest;
        cameraRequest = null;
        if (pending != null) pending.deny();
        if (browser != null) {
            browser.stopLoading();
            browser.destroy();
            browser = null;
        }
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (browser.canGoBack()) browser.goBack();
        else super.onBackPressed();
    }
}
