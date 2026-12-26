package com.jinpan.scraphub;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "jinpan_scraphub_store";
    private static final String CRASH_KEY = "__last_crash_log";
    private static final String APP_ASSET_HOST = "appassets.androidplatform.net";
    private static final String APP_ENTRY_URL = "https://" + APP_ASSET_HOST + "/index.html";
    private static final int FILE_CHOOSER_REQ_CODE = 10042;

    private FrameLayout rootLayout;
    private WebView webView;
    private boolean pageReady = false;
    private int lastTopDp = 32;
    private int lastBottomDp = 16;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Global uncaught exception logger to avoid silent force-close
        final Thread.UncaughtExceptionHandler defaultHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override
            public void uncaughtException(Thread thread, Throwable throwable) {
                try {
                    StringWriter sw = new StringWriter();
                    throwable.printStackTrace(new PrintWriter(sw));
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                            .edit()
                            .putString(CRASH_KEY, sw.toString())
                            .commit();
                } catch (Throwable ignored) {}
                if (defaultHandler != null) {
                    defaultHandler.uncaughtException(thread, throwable);
                }
            }
        });

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0F1E36"));
        setContentView(rootLayout);

        // If previous run crashed, show diagnostic screen instead of crash-looping
        try {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String prevCrash = sp.getString(CRASH_KEY, null);
            if (prevCrash != null && !prevCrash.isEmpty()) {
                sp.edit().remove(CRASH_KEY).apply();
                showErrorView("上次运行发生异常，已自动记录诊断日志：", prevCrash);
                return;
            }
        } catch (Throwable ignored) {}

        rootLayout.post(new Runnable() {
            @Override
            public void run() {
                setupEdgeToEdgeSafe();
                initWebViewSafe();
            }
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (rootLayout != null) {
            rootLayout.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        rootLayout.requestApplyInsets();
                    } catch (Throwable ignored) {}
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ_CODE) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                String dataString = data.getDataString();
                if (dataString != null) {
                    results = new Uri[]{Uri.parse(dataString)};
                } else if (data.getClipData() != null) {
                    ClipData clip = data.getClipData();
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    protected void onDestroy() {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            try {
                rootLayout.removeView(webView);
                webView.destroy();
            } catch (Throwable ignored) {}
            webView = null;
        }
        super.onDestroy();
    }

    private void setupEdgeToEdgeSafe() {
        try {
            Window window = getWindow();
            if (window == null) return;
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false);
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
                WindowInsetsController ctrl = window.getInsetsController();
                if (ctrl != null) {
                    ctrl.setSystemBarsAppearance(
                            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                            WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    );
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
                int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
                window.getDecorView().setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {}

        try {
            rootLayout.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    try {
                        float density = getResources().getDisplayMetrics().density;
                        if (density <= 0f) density = 3.0f;

                        int topPx = 0;
                        int bottomPx = 0;
                        boolean kbOpen = false;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            Insets sys = insets.getInsets(WindowInsets.Type.statusBars() | WindowInsets.Type.displayCutout());
                            Insets nav = insets.getInsets(WindowInsets.Type.navigationBars());
                            Insets ime = insets.getInsets(WindowInsets.Type.ime());
                            topPx = sys.top;
                            bottomPx = nav.bottom;
                            kbOpen = ime.bottom > (int) (100 * density);
                            v.setPadding(0, 0, 0, kbOpen ? ime.bottom : 0);
                        } else {
                            topPx = insets.getSystemWindowInsetTop();
                            bottomPx = insets.getSystemWindowInsetBottom();
                        }

                        lastTopDp = Math.round(topPx / density);
                        lastBottomDp = Math.round(bottomPx / density);
                        pushInsetsToJs();
                        if (pageReady && webView != null) {
                            final boolean fk = kbOpen;
                            webView.evaluateJavascript("if(window.__setKeyboardOpen)window.__setKeyboardOpen(" + fk + ");", null);
                        }
                    } catch (Throwable ignored) {}
                    return insets;
                }
            });
            rootLayout.requestApplyInsets();
        } catch (Throwable ignored) {}
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @SuppressWarnings("deprecation")
    private void initWebViewSafe() {
        Throwable firstErr = null;
        WebView wv = null;
        try {
            wv = new WebView(this);
        } catch (Throwable t1) {
            firstErr = t1;
            // Fallback for Android 15/16 WebView ResourcesImpl quirk
            try {
                wv = new WebView(getApplicationContext());
            } catch (Throwable t2) {
                StringWriter sw = new StringWriter();
                sw.append("Primary: ");
                firstErr.printStackTrace(new PrintWriter(sw));
                sw.append("\nFallback: ");
                t2.printStackTrace(new PrintWriter(sw));
                showErrorView("系统 WebView 初始化失败：", sw.toString());
                return;
            }
        }

        try {
            webView = wv;
            webView.setBackgroundColor(Color.parseColor("#0F1E36"));
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setTextZoom(100);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
            settings.setAllowFileAccess(true);
            settings.setAllowFileAccessFromFileURLs(true);
            settings.setAllowUniversalAccessFromFileURLs(true);
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            }

            webView.addJavascriptInterface(new AndroidBridge(this), "AndroidBridge");
            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                    if (filePathCallback != null) {
                        filePathCallback.onReceiveValue(null);
                    }
                    filePathCallback = callback;
                    try {
                        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("*/*");
                        startActivityForResult(Intent.createChooser(intent, "选择账本或备份文件"), FILE_CHOOSER_REQ_CODE);
                        return true;
                    } catch (Throwable t) {
                        filePathCallback = null;
                        return false;
                    }
                }
            });

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (request != null && request.getUrl() != null) {
                        Uri uri = request.getUrl();
                        if (APP_ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                            return serveAsset(uri);
                        }
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request == null || request.getUrl() == null) return false;
                    Uri uri = request.getUrl();
                    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
                    if (APP_ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                        return false;
                    }
                    if ("tel".equals(scheme)) {
                        try {
                            Intent i = new Intent(Intent.ACTION_DIAL, uri);
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(i);
                        } catch (Throwable ignored) {}
                        return true;
                    }
                    if ("mailto".equals(scheme) || "http".equals(scheme) || "https".equals(scheme)) {
                        try {
                            Intent i = new Intent(Intent.ACTION_VIEW, uri);
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(i);
                        } catch (Throwable ignored) {}
                        return true;
                    }
                    return false;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    pageReady = true;
                    pushInsetsToJs();
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request != null && request.isForMainFrame()) {
                        String msg = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null)
                                ? String.valueOf(error.getDescription())
                                : "页面加载失败";
                        showErrorView("页面加载出错：", msg);
                    }
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    try {
                        rootLayout.removeView(view);
                        view.destroy();
                    } catch (Throwable ignored) {}
                    webView = null;
                    showErrorView("WebView 渲染进程已退出，请点击下方重试。", "render_process_gone");
                    return true;
                }
            });

            rootLayout.removeAllViews();
            rootLayout.addView(webView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            webView.loadUrl(APP_ENTRY_URL);
        } catch (Throwable t) {
            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));
            showErrorView("应用界面启动失败：", sw.toString());
        }
    }

    private WebResourceResponse serveAsset(Uri uri) {
        String rawPath = uri.getPath();
        if (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) {
            rawPath = "index.html";
        } else {
            while (rawPath.startsWith("/")) {
                rawPath = rawPath.substring(1);
            }
            if (rawPath.isEmpty() || rawPath.endsWith("/")) {
                rawPath = rawPath + "index.html";
            }
        }
        String assetPath = Uri.decode(rawPath);
        if (assetPath == null || assetPath.contains("..")) {
            return makeErrorResponse(403, "Forbidden");
        }

        try {
            InputStream is = getAssets().open(assetPath);
            String mime = guessMimeType(assetPath);
            String encoding = isTextMime(mime) ? "UTF-8" : null;
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Access-Control-Allow-Origin", "*");
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, is);
        } catch (Throwable e) {
            return makeErrorResponse(404, "Not Found: " + assetPath);
        }
    }

    private WebResourceResponse makeErrorResponse(int statusCode, String message) {
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Access-Control-Allow-Origin", "*");
        ByteArrayInputStream bis = new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8));
        return new WebResourceResponse("text/plain", "UTF-8", statusCode, statusCode == 404 ? "Not Found" : "Error", headers, bis);
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".xml") || lower.endsWith(".dat")) return "application/xml";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || "application/javascript".equals(mime)
                || "application/json".equals(mime)
                || "application/xml".equals(mime)
                || "image/svg+xml".equals(mime);
    }

    private String readAssetUtf8(String name) {
        InputStream is = null;
        try {
            is = getAssets().open(name);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Throwable t) {
            return null;
        } finally {
            if (is != null) {
                try { is.close(); } catch (Throwable ignored) {}
            }
        }
    }

    private void showErrorView(final String title, final String detail) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    rootLayout.removeAllViews();
                    LinearLayout wrap = new LinearLayout(MainActivity.this);
                    wrap.setOrientation(LinearLayout.VERTICAL);
                    wrap.setBackgroundColor(Color.parseColor("#0F1E36"));
                    int p = (int) (20 * getResources().getDisplayMetrics().density);
                    wrap.setPadding(p, p * 2, p, p);

                    TextView tvTitle = new TextView(MainActivity.this);
                    tvTitle.setText(title);
                    tvTitle.setTextColor(Color.parseColor("#FDE6A4"));
                    tvTitle.setTextSize(18f);
                    wrap.addView(tvTitle);

                    ScrollView sv = new ScrollView(MainActivity.this);
                    TextView tvErr = new TextView(MainActivity.this);
                    tvErr.setText(detail == null ? "" : detail);
                    tvErr.setTextColor(Color.WHITE);
                    tvErr.setTextSize(12f);
                    tvErr.setPadding(0, p / 2, 0, p / 2);
                    sv.addView(tvErr);
                    wrap.addView(sv, new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

                    LinearLayout btnRow = new LinearLayout(MainActivity.this);
                    btnRow.setOrientation(LinearLayout.HORIZONTAL);
                    btnRow.setGravity(Gravity.CENTER);

                    Button bCopy = new Button(MainActivity.this);
                    bCopy.setText("复制错误日志");
                    bCopy.setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                            if (cm != null) {
                                cm.setPrimaryClip(ClipData.newPlainText("error", title + "\n" + detail));
                                Toast.makeText(MainActivity.this, "已复制错误日志", Toast.LENGTH_SHORT).show();
                            }
                        }
                    });

                    Button bRetry = new Button(MainActivity.this);
                    bRetry.setText("重新启动");
                    bRetry.setOnClickListener(new View.OnClickListener() {
                        @Override
                        public void onClick(View v) {
                            initWebViewSafe();
                        }
                    });

                    btnRow.addView(bCopy);
                    btnRow.addView(bRetry);
                    wrap.addView(btnRow);

                    rootLayout.addView(wrap, new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                    ));
                } catch (Throwable ignored) {}
            }
        });
    }

    private void pushInsetsToJs() {
        if (pageReady && webView != null) {
            try {
                webView.evaluateJavascript(
                        "if(window.__applyInsets)window.__applyInsets(" + lastTopDp + "," + lastBottomDp + ");",
                        null
                );
            } catch (Throwable ignored) {}
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null || !pageReady) {
            super.onBackPressed();
            return;
        }
        try {
            webView.evaluateJavascript("window.__handleBack ? window.__handleBack() : false;", new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!"true".equals(value)) {
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            MainActivity.super.onBackPressed();
                        }
                    }
                }
            });
        } catch (Throwable t) {
            super.onBackPressed();
        }
    }

    private static class SymbolMeta {
        final String symbol;
        final String name;
        final String metal;
        final String exchange;
        final String unit;
        final double gramFactor;
        final double kgFactor;

        SymbolMeta(String symbol, String name, String metal, String exchange, String unit, double gramFactor, double kgFactor) {
            this.symbol = symbol;
            this.name = name;
            this.metal = metal;
            this.exchange = exchange;
            this.unit = unit;
            this.gramFactor = gramFactor;
            this.kgFactor = kgFactor;
        }
    }

    private static final SymbolMeta[] DOMESTIC_SYMBOLS = new SymbolMeta[]{
            new SymbolMeta("AU0", "沪金主连", "gold", "上期所", "元/克", 1.0, 1000.0),
            new SymbolMeta("AG0", "沪银主连", "silver", "上期所", "元/千克", 0.001, 1.0),
            new SymbolMeta("CU0", "沪铜主连", "copper", "上期所", "元/吨", 0.000001, 0.001),
            new SymbolMeta("PD0", "广期钯主连", "palladium", "广期所", "元/克", 1.0, 1000.0)
    };

    private class AndroidBridge {
        private final Context ctx;
        private final SharedPreferences prefs;

        AndroidBridge(Context context) {
            this.ctx = context.getApplicationContext();
            this.prefs = this.ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        }

        @JavascriptInterface
        public String getAppInfo() {
            try {
                JSONObject obj = new JSONObject();
                obj.put("platform", "android");
                obj.put("version", "3.0.0");
                obj.put("versionCode", 300);
                obj.put("packageName", "com.jinpan.scraphub");
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                return obj.toString();
            } catch (Throwable t) {
                return "{\"platform\":\"android\",\"version\":\"3.0.0\"}";
            }
        }

        @JavascriptInterface
        public String fetchDomesticQuotes() {
            ExecutorService pool = Executors.newFixedThreadPool(5);
            try {
                Future<Map<String, String[]>> liveFuture = pool.submit(new Callable<Map<String, String[]>>() {
                    @Override
                    public Map<String, String[]> call() {
                        return fetchSinaRealtimeMap();
                    }
                });

                Map<String, Future<JSONArray>> klineFutures = new LinkedHashMap<String, Future<JSONArray>>();
                for (final SymbolMeta meta : DOMESTIC_SYMBOLS) {
                    klineFutures.put(meta.symbol, pool.submit(new Callable<JSONArray>() {
                        @Override
                        public JSONArray call() {
                            return fetchSinaDailyKline(meta.symbol, 30);
                        }
                    }));
                }

                Map<String, String[]> liveMap = liveFuture.get(9, TimeUnit.SECONDS);
                JSONArray quotesArr = new JSONArray();

                for (SymbolMeta meta : DOMESTIC_SYMBOLS) {
                    String[] parts = liveMap != null ? liveMap.get(meta.symbol) : null;
                    JSONArray history = new JSONArray();
                    try {
                        Future<JSONArray> kf = klineFutures.get(meta.symbol);
                        if (kf != null) {
                            JSONArray fetched = kf.get(9, TimeUnit.SECONDS);
                            if (fetched != null) history = fetched;
                        }
                    } catch (Throwable ignored) {}

                    if (parts == null || parts.length < 11) {
                        continue;
                    }

                    double open = parseDoubleSafe(parts[2]);
                    double high = parseDoubleSafe(parts[3]);
                    double low = parseDoubleSafe(parts[4]);
                    double prevClose = parseDoubleSafe(parts[5]);
                    double bid = parseDoubleSafe(parts[6]);
                    double latest = parseDoubleSafe(parts[8]);
                    double settle = parseDoubleSafe(parts[9]);
                    double prevSettle = parseDoubleSafe(parts[10]);

                    double price = latest > 0 ? latest : (bid > 0 ? bid : (settle > 0 ? settle : (prevSettle > 0 ? prevSettle : prevClose)));
                    if (price <= 0 && history.length() > 0) {
                        price = history.getJSONObject(history.length() - 1).optDouble("c", 0.0);
                    }
                    double base = prevSettle > 0 ? prevSettle : (prevClose > 0 ? prevClose : price);
                    double change = roundNum(price - base, 2);
                    double changePct = base > 0 ? roundNum((change / base) * 100.0, 2) : 0.0;

                    String tradeDate = (parts.length > 17 && parts[17] != null && !parts[17].trim().isEmpty())
                            ? parts[17].trim()
                            : getBeijingDate();
                    String tradeTime = formatSinaTime(parts.length > 1 ? parts[1] : "");

                    int gramDigits = "CU0".equals(meta.symbol) ? 6 : 4;
                    JSONObject q = new JSONObject();
                    q.put("symbol", meta.symbol);
                    q.put("name", meta.name);
                    q.put("metal", meta.metal);
                    q.put("exchange", meta.exchange);
                    q.put("price", roundNum(price, 2));
                    q.put("unit", meta.unit);
                    q.put("per_gram", roundNum(price * meta.gramFactor, gramDigits));
                    q.put("per_kg", roundNum(price * meta.kgFactor, 2));
                    q.put("prev_settle", roundNum(base, 2));
                    q.put("open", roundNum(open > 0 ? open : price, 2));
                    q.put("high", roundNum(high > 0 ? high : price, 2));
                    q.put("low", roundNum(low > 0 ? low : price, 2));
                    q.put("change", change);
                    q.put("change_pct", changePct);
                    q.put("trade_date", tradeDate);
                    q.put("trade_time", tradeTime);
                    q.put("history", history);
                    quotesArr.put(q);
                }

                if (quotesArr.length() > 0) {
                    JSONObject root = new JSONObject();
                    root.put("updated_at", getBeijingIsoTime());
                    root.put("source", "sina_futures");
                    root.put("stale", false);
                    root.put("quotes", quotesArr);
                    return root.toString();
                }
            } catch (Throwable ignored) {
            } finally {
                pool.shutdownNow();
            }

            // Offline fallback to bundled snapshot
            String fallback = readAssetUtf8("data/market_quotes.json");
            if (fallback != null && !fallback.trim().isEmpty()) {
                return fallback;
            }
            return "{\"updated_at\":\"" + getBeijingIsoTime() + "\",\"source\":\"offline_empty\",\"quotes\":[]}";
        }

        private Map<String, String[]> fetchSinaRealtimeMap() {
            Map<String, String[]> map = new HashMap<String, String[]>();
            String body = httpGetString(
                    "https://hq.sinajs.cn/list=nf_AU0,nf_AG0,nf_CU0,nf_PD0",
                    Charset.forName("GBK")
            );
            if (body == null || body.isEmpty()) return map;
            String[] lines = body.split("\\r?\\n");
            for (String line : lines) {
                int eq = line.indexOf('=');
                if (eq < 0) continue;
                String left = line.substring(0, eq);
                int idx = left.lastIndexOf("nf_");
                if (idx < 0) continue;
                String sym = left.substring(idx + 3).trim();
                int q1 = line.indexOf('"', eq);
                int q2 = line.lastIndexOf('"');
                if (q1 >= 0 && q2 > q1) {
                    String payload = line.substring(q1 + 1, q2);
                    if (!payload.isEmpty()) {
                        map.put(sym, payload.split(",", -1));
                    }
                }
            }
            return map;
        }

        private JSONArray fetchSinaDailyKline(String symbol, int days) {
            JSONArray out = new JSONArray();
            try {
                String url = "https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_"
                        + symbol + "=/InnerFuturesNewService.getDailyKLine?symbol=" + symbol;
                String body = httpGetString(url, StandardCharsets.UTF_8);
                if (body == null || body.isEmpty()) return out;
                int start = body.indexOf('[');
                int end = body.lastIndexOf(']');
                if (start < 0 || end <= start) return out;
                JSONArray raw = new JSONArray(body.substring(start, end + 1));
                int begin = Math.max(0, raw.length() - days);
                for (int i = begin; i < raw.length(); i++) {
                    JSONObject item = raw.optJSONObject(i);
                    if (item == null) continue;
                    String d = item.optString("d", "");
                    double o = parseDoubleSafe(item.optString("o", "0"));
                    double c = parseDoubleSafe(item.optString("c", "0"));
                    double h = parseDoubleSafe(item.optString("h", "0"));
                    double l = parseDoubleSafe(item.optString("l", "0"));
                    if (!d.isEmpty() && c > 0) {
                        JSONObject row = new JSONObject();
                        row.put("d", d);
                        row.put("o", roundNum(o > 0 ? o : c, 2));
                        row.put("h", roundNum(h > 0 ? h : c, 2));
                        row.put("l", roundNum(l > 0 ? l : c, 2));
                        row.put("c", roundNum(c, 2));
                        out.put(row);
                    }
                }
            } catch (Throwable ignored) {}
            return out;
        }

        private String httpGetString(String urlStr, Charset charset) {
            HttpURLConnection conn = null;
            InputStream is = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("Referer", "https://finance.sina.com.cn/futures/");
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36");
                conn.setRequestProperty("Accept", "*/*");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) return null;
                is = conn.getInputStream();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return new String(bos.toByteArray(), charset);
            } catch (Throwable t) {
                return null;
            } finally {
                if (is != null) {
                    try { is.close(); } catch (Throwable ignored) {}
                }
                if (conn != null) {
                    try { conn.disconnect(); } catch (Throwable ignored) {}
                }
            }
        }

        private double parseDoubleSafe(String s) {
            if (s == null) return 0.0;
            try {
                return Double.parseDouble(s.trim());
            } catch (Throwable t) {
                return 0.0;
            }
        }

        private double roundNum(double v, int digits) {
            double scale = Math.pow(10, digits);
            return Math.round(v * scale) / scale;
        }

        private String formatSinaTime(String raw) {
            if (raw == null) return "";
            String t = raw.trim();
            if (t.length() == 6 && !t.contains(":")) {
                return t.substring(0, 2) + ":" + t.substring(2, 4) + ":" + t.substring(4, 6);
            }
            return t;
        }

        private String getBeijingIsoTime() {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'+08:00'", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
            return sdf.format(new Date());
        }

        private String getBeijingDate() {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
            return sdf.format(new Date());
        }

        @JavascriptInterface
        public void saveData(String key, String value) {
            if (key == null) return;
            prefs.edit().putString(key, value == null ? "" : value).apply();
        }

        @JavascriptInterface
        public String loadData(String key) {
            if (key == null) return null;
            return prefs.getString(key, null);
        }

        @JavascriptInterface
        public void copyText(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm != null) {
                            cm.setPrimaryClip(ClipData.newPlainText("金算盘收货Pro", text == null ? "" : text));
                        }
                    } catch (Throwable ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void haptic(final String type) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (webView == null) return;
                        int code = HapticFeedbackConstants.CLOCK_TICK;
                        if ("success".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            code = HapticFeedbackConstants.CONFIRM;
                        } else if ("error".equals(type) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            code = HapticFeedbackConstants.REJECT;
                        } else if ("medium".equals(type)) {
                            code = HapticFeedbackConstants.VIRTUAL_KEY;
                        }
                        webView.performHapticFeedback(code);
                    } catch (Throwable ignored) {}
                }
            });
        }

        @JavascriptInterface
        public boolean saveImageToGallery(String base64Png, String fileName) {
            try {
                byte[] bytes = decodeBase64Payload(base64Png);
                String safeName = sanitizeName(fileName, ".png");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                    cv.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/金算盘凭证");
                    cv.put(MediaStore.Images.Media.IS_PENDING, 1);
                    ContentResolver resolver = ctx.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return false;
                    OutputStream os = resolver.openOutputStream(uri);
                    if (os == null) return false;
                    os.write(bytes);
                    os.flush();
                    os.close();
                    cv.clear();
                    cv.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, cv, null, null);
                    return true;
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "金算盘凭证");
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safeName);
                    FileOutputStream fos = new FileOutputStream(out);
                    fos.write(bytes);
                    fos.flush();
                    fos.close();
                    sendBroadcast(new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.fromFile(out)));
                    return true;
                }
            } catch (Throwable e) {
                return false;
            }
        }

        @JavascriptInterface
        public void shareImage(final String base64Png, final String fileName) {
            try {
                byte[] bytes = decodeBase64Payload(base64Png);
                final File out = writeSharedCacheFile(bytes, sanitizeName(fileName, ".png"));
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Uri uri = ExportFileProvider.getUriForFile(out);
                            Intent intent = new Intent(Intent.ACTION_SEND);
                            intent.setType("image/png");
                            intent.putExtra(Intent.EXTRA_STREAM, uri);
                            intent.putExtra(Intent.EXTRA_TEXT, "金算盘 · 贵金属废料收货凭证 / 往来对账单");
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            intent.setClipData(ClipData.newRawUri("jinpan_receipt", uri));
                            Intent chooser = Intent.createChooser(intent, "分享凭证图片（微信/QQ/钉钉）");
                            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(chooser);
                        } catch (Throwable ignored) {}
                    }
                });
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public boolean saveTextFile(final String content, final String fileName, final String mimeType) {
            try {
                String safeName = sanitizeName(fileName, ".csv");
                String rawMime = (mimeType != null && !mimeType.trim().isEmpty())
                        ? mimeType.trim()
                        : guessExportMime(safeName);
                int semi = rawMime.indexOf(';');
                String effectiveMime = semi > 0 ? rawMime.substring(0, semi).trim() : rawMime;
                if (effectiveMime.isEmpty()) effectiveMime = guessExportMime(safeName);
                String payload = content == null ? "" : content;
                if (safeName.toLowerCase(Locale.US).endsWith(".csv") && !payload.startsWith("\uFEFF")) {
                    payload = "\uFEFF" + payload;
                }
                byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);

                // 1. Save to Downloads/金算盘报表
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    cv.put(MediaStore.Downloads.MIME_TYPE, effectiveMime);
                    cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/金算盘报表");
                    cv.put(MediaStore.Downloads.IS_PENDING, 1);
                    ContentResolver resolver = ctx.getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri != null) {
                        OutputStream os = resolver.openOutputStream(uri);
                        if (os != null) {
                            os.write(bytes);
                            os.flush();
                            os.close();
                        }
                        cv.clear();
                        cv.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(uri, cv, null, null);
                    }
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "金算盘报表");
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safeName);
                    FileOutputStream fos = new FileOutputStream(out);
                    fos.write(bytes);
                    fos.flush();
                    fos.close();
                }

                // 2. Write shareable cache copy & prompt system share/open sheet
                final File cacheFile = writeSharedCacheFile(bytes, safeName);
                final String finalMime = effectiveMime;
                final String displaySavedName = safeName;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Toast.makeText(MainActivity.this, "已保存至 Downloads/金算盘报表/" + displaySavedName, Toast.LENGTH_SHORT).show();
                            Uri uri = ExportFileProvider.getUriForFile(cacheFile);
                            Intent intent = new Intent(Intent.ACTION_SEND);
                            intent.setType(finalMime);
                            intent.putExtra(Intent.EXTRA_STREAM, uri);
                            intent.putExtra(Intent.EXTRA_SUBJECT, displaySavedName);
                            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            intent.setClipData(ClipData.newRawUri("jinpan_report", uri));
                            Intent chooser = Intent.createChooser(intent, "发送或打开导出报表");
                            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(chooser);
                        } catch (Throwable ignored) {}
                    }
                });
                return true;
            } catch (Throwable e) {
                return false;
            }
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || url.trim().isEmpty()) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Throwable ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void dialPhone(final String phone) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + (phone == null ? "" : phone.trim())));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Throwable ignored) {}
                }
            });
        }

        private byte[] decodeBase64Payload(String raw) {
            if (raw == null) return new byte[0];
            String trimmed = raw.trim();
            int comma = trimmed.indexOf(',');
            if (trimmed.startsWith("data:") && comma >= 0) {
                trimmed = trimmed.substring(comma + 1);
            }
            return Base64.decode(trimmed, Base64.DEFAULT);
        }

        private File writeSharedCacheFile(byte[] bytes, String safeName) throws Exception {
            File dir = new File(ctx.getCacheDir(), "shared");
            if (!dir.exists()) dir.mkdirs();
            File[] olds = dir.listFiles();
            if (olds != null) {
                long now = System.currentTimeMillis();
                for (File o : olds) {
                    if (now - o.lastModified() > 3600000L) {
                        o.delete();
                    }
                }
            }
            File out = new File(dir, safeName);
            FileOutputStream fos = new FileOutputStream(out);
            fos.write(bytes);
            fos.flush();
            fos.close();
            return out;
        }

        private String sanitizeName(String raw, String defaultExt) {
            if (raw == null || raw.trim().isEmpty()) {
                return "jinpan_" + System.currentTimeMillis() + defaultExt;
            }
            String s = raw.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
            if (!s.contains(".")) {
                s += defaultExt;
            }
            return s;
        }

        private String guessExportMime(String name) {
            String lower = name.toLowerCase(Locale.US);
            if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
            if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            if (lower.endsWith(".csv")) return "text/csv";
            if (lower.endsWith(".json")) return "application/json";
            return "text/plain";
        }
    }
}
